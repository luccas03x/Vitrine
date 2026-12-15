/*
 * Análise das vendas: transforma as linhas da planilha em pedidos e calcula
 * os números do painel (totais, comparação com o período anterior,
 * desempenho por produto, séries para os gráficos e alertas automáticos).
 *
 * Nada aqui mexe na tela, então tudo pode ser testado com `node --test`.
 */
(function () {
  "use strict";
  const V = (globalThis.Vitrine = globalThis.Vitrine || {});
  const DIA = 86400000;

  // ── Planilha → pedidos ──────────────────────

  /**
   * Converte as linhas da planilha em pedidos, usando o mapa de colunas.
   * Tarifas e frete viram sempre valores positivos (custos), porque cada
   * relatório usa um sinal diferente.
   */
  function montarPedidos(linhas, mapa) {
    const pedidos = [];
    let ignoradas = 0;
    const pegar = (linha, campo) => (mapa[campo] === undefined ? "" : linha[mapa[campo]]);

    linhas.forEach((linha, i) => {
      const data = V.lerData(pegar(linha, "data"));
      const receita = V.lerNumero(pegar(linha, "receita"));
      if (!data || !isFinite(receita)) { ignoradas++; return; }

      const titulo = String(pegar(linha, "titulo") || "").trim() || "(sem título)";
      const sku = String(pegar(linha, "sku") || "").trim();
      const unidades = V.lerNumero(pegar(linha, "unidades"));
      const tarifa = V.lerNumero(pegar(linha, "tarifa"));
      const frete = V.lerNumero(pegar(linha, "frete"));
      const estado = String(pegar(linha, "estado") || "").trim();

      pedidos.push({
        id: String(pegar(linha, "id") || "").trim() || "linha-" + (i + 1),
        data,
        titulo,
        sku,
        chave: (sku || titulo).toLowerCase(),
        unidades: isFinite(unidades) && unidades > 0 ? unidades : 1,
        receita: Math.abs(receita),
        tarifa: isFinite(tarifa) ? Math.abs(tarifa) : 0,
        frete: isFinite(frete) ? Math.abs(frete) : 0,
        estado,
        cancelado: /cancel|devol|reembols|estorn|nao entregue/.test(V.normalizar(estado)),
      });
    });

    pedidos.sort((a, b) => a.data - b.data);
    return { pedidos, ignoradas };
  }

  // ── Períodos ────────────────────────────────

  function inicioDoDia(d) {
    return new Date(d.getFullYear(), d.getMonth(), d.getDate());
  }

  /**
   * Recorta os pedidos dos últimos `dias` dias (contando a partir do último
   * dia com venda) e também o período anterior, do mesmo tamanho, para
   * comparação. Com dias = 0, usa tudo e não há período anterior.
   */
  function recortar(pedidos, dias) {
    if (!pedidos.length) return { atual: [], anterior: [], inicio: null, fim: null };
    const fim = inicioDoDia(pedidos[pedidos.length - 1].data);
    const primeiro = inicioDoDia(pedidos[0].data);
    if (!dias) return { atual: pedidos, anterior: [], inicio: primeiro, fim, completo: true };

    const inicio = new Date(fim.getFullYear(), fim.getMonth(), fim.getDate() - (dias - 1));
    const inicioAnterior = new Date(inicio.getFullYear(), inicio.getMonth(), inicio.getDate() - dias);
    const fimDoDia = fim.getTime() + DIA;
    return {
      atual: pedidos.filter((p) => p.data >= inicio && p.data < fimDoDia),
      // Só compara se a planilha cobre o período anterior inteiro
      anterior: primeiro <= inicioAnterior ? pedidos.filter((p) => p.data >= inicioAnterior && p.data < inicio) : [],
      temAnterior: primeiro <= inicioAnterior,
      inicio,
      fim,
    };
  }

  // ── Totais ──────────────────────────────────

  function resumir(pedidos) {
    const r = {
      bruto: 0, tarifas: 0, frete: 0, liquido: 0, margem: 0,
      pedidos: 0, unidades: 0, ticket: 0,
      cancelados: 0, valorCancelado: 0, taxaCancelamento: 0,
    };
    const ids = new Set();
    const idsCancelados = new Set();
    for (const p of pedidos) {
      if (p.cancelado) {
        idsCancelados.add(p.id);
        r.valorCancelado += p.receita;
        continue;
      }
      ids.add(p.id);
      r.bruto += p.receita;
      r.tarifas += p.tarifa;
      r.frete += p.frete;
      r.unidades += p.unidades;
    }
    r.pedidos = ids.size;
    r.cancelados = idsCancelados.size;
    r.liquido = r.bruto - r.tarifas - r.frete;
    r.margem = r.bruto ? r.liquido / r.bruto : 0;
    r.ticket = r.pedidos ? r.bruto / r.pedidos : 0;
    const total = r.pedidos + r.cancelados;
    r.taxaCancelamento = total ? r.cancelados / total : 0;
    return r;
  }

  /** Variação percentual (0.12 = +12%). null quando não dá para comparar. */
  function variacao(atual, anterior) {
    if (!anterior) return null;
    return (atual - anterior) / Math.abs(anterior);
  }

  // ── Por produto ─────────────────────────────

  function porProduto(pedidos) {
    const mapa = new Map();
    for (const p of pedidos) {
      if (p.cancelado) continue;
      let item = mapa.get(p.chave);
      if (!item) {
        item = { chave: p.chave, titulo: p.titulo, sku: p.sku, pedidos: 0, unidades: 0, bruto: 0, custos: 0, liquido: 0 };
        mapa.set(p.chave, item);
      }
      item.pedidos++;
      item.unidades += p.unidades;
      item.bruto += p.receita;
      item.custos += p.tarifa + p.frete;
    }
    const lista = [...mapa.values()];
    const totalLiquido = lista.reduce((s, i) => s + (i.bruto - i.custos), 0);
    for (const i of lista) {
      i.liquido = i.bruto - i.custos;
      i.margem = i.bruto ? i.liquido / i.bruto : 0;
      i.participacao = totalLiquido > 0 ? i.liquido / totalLiquido : 0;
      i.precoMedio = i.unidades ? i.bruto / i.unidades : 0;
    }
    return lista.sort((a, b) => b.liquido - a.liquido);
  }

  // ── Séries para os gráficos ─────────────────

  /**
   * Soma bruto e líquido por dia, semana ou mês, preenchendo com zero os
   * dias sem venda (senão o gráfico "pula" esses dias).
   */
  function serie(pedidos, inicio, fim, passo) {
    if (!inicio || !fim) return [];
    const chaveDe = (d) => {
      d = inicioDoDia(d);
      if (passo === "semana") return new Date(d.getFullYear(), d.getMonth(), d.getDate() - ((d.getDay() + 6) % 7)); // segunda-feira
      if (passo === "mes") return new Date(d.getFullYear(), d.getMonth(), 1);
      return d;
    };
    const proximo = (d) =>
      passo === "semana" ? new Date(d.getFullYear(), d.getMonth(), d.getDate() + 7)
      : passo === "mes" ? new Date(d.getFullYear(), d.getMonth() + 1, 1)
      : new Date(d.getFullYear(), d.getMonth(), d.getDate() + 1);

    const pontos = new Map();
    for (let d = chaveDe(inicio); d <= fim; d = proximo(d)) {
      pontos.set(d.getTime(), { data: d, bruto: 0, liquido: 0, pedidos: 0 });
    }
    for (const p of pedidos) {
      if (p.cancelado) continue;
      const ponto = pontos.get(chaveDe(p.data).getTime());
      if (!ponto) continue;
      ponto.bruto += p.receita;
      ponto.liquido += p.receita - p.tarifa - p.frete;
      ponto.pedidos++;
    }
    return [...pontos.values()];
  }

  /** Escolhe o agrupamento que deixa o gráfico legível. */
  function passoIdeal(inicio, fim) {
    const dias = Math.round((fim - inicio) / DIA) + 1;
    if (dias <= 62) return "dia";
    if (dias <= 400) return "semana";
    return "mes";
  }

  const DIAS_SEMANA = ["Domingo", "Segunda", "Terça", "Quarta", "Quinta", "Sexta", "Sábado"];

  /** Média de faturamento líquido por dia da semana (segunda a domingo). */
  function porDiaDaSemana(pedidos, inicio, fim) {
    const soma = Array(7).fill(0);
    const ocorrencias = Array(7).fill(0);
    if (inicio && fim) {
      for (let d = new Date(inicio); d <= fim; d = new Date(d.getFullYear(), d.getMonth(), d.getDate() + 1)) {
        ocorrencias[d.getDay()]++;
      }
    }
    for (const p of pedidos) if (!p.cancelado) soma[p.data.getDay()] += p.receita - p.tarifa - p.frete;
    return [1, 2, 3, 4, 5, 6, 0].map((i) => ({
      dia: DIAS_SEMANA[i],
      media: ocorrencias[i] ? soma[i] / ocorrencias[i] : 0,
    }));
  }

  // ── Alertas automáticos ─────────────────────

  const real = (n) => "R$ " + n.toLocaleString("pt-BR", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  const pct = (n, casas = 0) => (n * 100).toLocaleString("pt-BR", { maximumFractionDigits: casas }) + "%";

  /**
   * Regras simples que olham os números e escrevem frases curtas.
   * Cada alerta tem um tipo: "bom", "atencao" ou "info".
   */
  function gerarAlertas({ resumo, anterior, temAnterior, produtos, produtosAnteriores, diasSemana, dias }) {
    const alertas = [];
    if (!resumo.pedidos) return alertas;

    // 1. Comparação com o período anterior
    if (temAnterior && anterior.liquido > 0) {
      const v = variacao(resumo.liquido, anterior.liquido);
      if (Math.abs(v) >= 0.05) {
        alertas.push({
          tipo: v > 0 ? "bom" : "atencao",
          texto: `A receita líquida ${v > 0 ? "subiu" : "caiu"} ${pct(Math.abs(v))} em relação aos ${dias} dias anteriores (${real(anterior.liquido)} → ${real(resumo.liquido)}).`,
        });
      } else {
        alertas.push({ tipo: "info", texto: `A receita líquida ficou estável em relação aos ${dias} dias anteriores.` });
      }
    }

    // 2. Produto campeão e concentração
    const campeao = produtos[0];
    if (campeao && campeao.liquido > 0) {
      alertas.push({
        tipo: "info",
        texto: `“${campeao.titulo}” é o produto que mais rende: ${real(campeao.liquido)}, ${pct(campeao.participacao)} do total.`,
      });
      const top3 = produtos.slice(0, 3).reduce((s, p) => s + p.participacao, 0);
      if (produtos.length >= 6 && top3 >= 0.6) {
        alertas.push({
          tipo: "atencao",
          texto: `Os 3 produtos principais somam ${pct(top3)} da receita líquida. Se um deles tiver problema (estoque, concorrência, anúncio pausado), o faturamento sente muito.`,
        });
      }
    }

    // 3. Produto que vende mas quase não deixa dinheiro
    const comVendas = produtos.filter((p) => p.pedidos >= 3);
    const fraco = comVendas.filter((p) => p.margem < resumo.margem * 0.75).sort((a, b) => a.margem - b.margem)[0];
    if (fraco) {
      alertas.push({
        tipo: "atencao",
        texto: `“${fraco.titulo}” vendeu ${fraco.unidades} ${fraco.unidades === 1 ? "unidade" : "unidades"}, mas só sobra ${pct(fraco.margem)} de cada venda depois de tarifas e frete (a média da loja é ${pct(resumo.margem)}). Vale rever o preço ou o frete.`,
      });
    }

    // 4. Produtos que pararam de vender
    if (temAnterior && produtosAnteriores.length) {
      const atuais = new Set(produtos.map((p) => p.chave));
      const parados = produtosAnteriores.filter((p) => p.pedidos >= 3 && !atuais.has(p.chave));
      if (parados.length) {
        const nomes = parados.slice(0, 3).map((p) => `“${p.titulo}”`).join(", ");
        alertas.push({
          tipo: "atencao",
          texto: `${parados.length === 1 ? "Um produto parou" : parados.length + " produtos pararam"} de vender neste período: ${nomes}${parados.length > 3 ? " e outros" : ""}. Confira estoque e anúncio.`,
        });
      }
    }

    // 5. Melhor dia da semana (só com pelo menos 4 semanas e vendas suficientes)
    const ordenados = [...diasSemana].sort((a, b) => b.media - a.media);
    if (dias !== 7 && resumo.pedidos >= 30 && ordenados[0].media > 0 && ordenados[6].media >= 0 && ordenados[0].media > ordenados[6].media * 1.3) {
      alertas.push({
        tipo: "info",
        texto: `${ordenados[0].dia} é o melhor dia da semana (média de ${real(ordenados[0].media)} líquidos), e ${ordenados[6].dia.toLowerCase()} é o mais fraco. Bom para programar promoções.`,
      });
    }

    // 6. Cancelamentos
    if (resumo.taxaCancelamento >= 0.05) {
      alertas.push({
        tipo: "atencao",
        texto: `${pct(resumo.taxaCancelamento, 1)} dos pedidos foram cancelados ou devolvidos (${real(resumo.valorCancelado)} que deixaram de entrar). No Mercado Livre, isso também pode afetar a reputação.`,
      });
    }

    // 7. Peso das tarifas e do frete
    if (resumo.bruto > 0) {
      const custos = (resumo.tarifas + resumo.frete) / resumo.bruto;
      if (custos > 0) {
        alertas.push({
          tipo: custos > 0.3 ? "atencao" : "info",
          texto: `Tarifas e frete levam ${pct(custos)} de cada real vendido (${real(resumo.tarifas)} em tarifas e ${real(resumo.frete)} em frete).`,
        });
      }
    }

    return alertas;
  }

  // ── Resumo para a IA ────────────────────────

  /**
   * Texto compacto com os números já calculados. A IA recebe só isso,
   * nunca a planilha inteira: fica mais barato, mais rápido e não expõe
   * pedido por pedido.
   */
  function contextoParaIA({ resumo, anterior, temAnterior, produtos, diasSemana, serieDados, inicio, fim }) {
    const data = (d) => d.toLocaleDateString("pt-BR");
    const linhas = [
      `Período analisado: ${data(inicio)} a ${data(fim)}`,
      `Faturamento bruto: ${real(resumo.bruto)}`,
      `Tarifas do marketplace: ${real(resumo.tarifas)} · Frete pago pelo vendedor: ${real(resumo.frete)}`,
      `Receita líquida (bruto - tarifas - frete): ${real(resumo.liquido)} · Margem após tarifas e frete: ${pct(resumo.margem, 1)}`,
      `Pedidos: ${resumo.pedidos} · Unidades: ${resumo.unidades} · Ticket médio: ${real(resumo.ticket)}`,
      `Cancelados/devolvidos: ${resumo.cancelados} (${pct(resumo.taxaCancelamento, 1)})`,
    ];
    if (temAnterior) {
      linhas.push(
        `Período anterior (mesmo tamanho): bruto ${real(anterior.bruto)}, líquido ${real(anterior.liquido)}, ${anterior.pedidos} pedidos`
      );
    }
    linhas.push("", "Produtos (ordenados por receita líquida): título | unidades | bruto | líquido | margem");
    for (const p of produtos.slice(0, 25)) {
      linhas.push(`- ${p.titulo} | ${p.unidades} | ${real(p.bruto)} | ${real(p.liquido)} | ${pct(p.margem)}`);
    }
    if (produtos.length > 25) linhas.push(`(mais ${produtos.length - 25} produtos com vendas menores)`);
    linhas.push("", "Receita líquida média por dia da semana: " + diasSemana.map((d) => `${d.dia} ${real(d.media)}`).join(" · "));
    if (serieDados.length) {
      linhas.push("", "Evolução da receita líquida:");
      for (const s of serieDados.slice(-16)) linhas.push(`- ${data(s.data)}: ${real(s.liquido)} (${s.pedidos} pedidos)`);
    }
    return linhas.join("\n");
  }

  Object.assign(V, {
    montarPedidos, recortar, resumir, variacao, porProduto, serie, passoIdeal,
    porDiaDaSemana, gerarAlertas, contextoParaIA, formatar: { real, pct },
  });
})();
