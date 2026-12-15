/*
 * Interface: liga os arquivos, as telas, o painel e a conversa com a IA.
 * Os cálculos ficam em analise.js; aqui só se decide o que mostrar.
 */
(function () {
  "use strict";
  const V = window.Vitrine;
  const { real, pct } = V.formatar;
  const $ = (id) => document.getElementById(id);

  const estado = {
    planilha: null,   // { cabecalhos, linhas, mapa } como veio do leitor
    pedidos: [],
    nome: "",
    exemplo: false,
    dias: 30,
    ordem: { campo: "liquido", desc: true },
    produtos: [],
    contexto: "",
    historico: [],
  };

  // localStorage pode falhar (modo privado, bloqueios): aí a chave vale só até fechar a página.
  const memoria = {};
  const guardar = {
    ler: (k) => { try { return localStorage.getItem(k) || memoria[k] || ""; } catch (e) { return memoria[k] || ""; } },
    gravar: (k, v) => { memoria[k] = v; try { localStorage.setItem(k, v); } catch (e) { /* ignora */ } },
    apagar: (k) => { delete memoria[k]; try { localStorage.removeItem(k); } catch (e) { /* ignora */ } },
  };
  const CHAVE_IA = "vitrine_groq";

  // ── Telas ───────────────────────────────────
  function mostrarTela(nome) {
    for (const t of ["inicio", "colunas", "painel"]) $("tela-" + t).hidden = t !== nome;
    $("topo-arquivo").hidden = nome === "inicio";
    $("ajustar").hidden = nome !== "painel" || estado.exemplo;
    window.scrollTo(0, 0);
  }

  function mostrarErro(id, texto) {
    $(id).textContent = texto || "";
    $(id).hidden = !texto;
  }

  // ── Envio do arquivo ────────────────────────
  async function abrirArquivo(arquivo) {
    if (!arquivo) return;
    mostrarErro("erro-arquivo", "");
    $("soltar").classList.add("lendo");
    try {
      const planilha = await V.lerArquivo(arquivo);
      if (!planilha.linhas.length) throw new Error("Não encontrei vendas na planilha, só o cabeçalho.");
      estado.planilha = planilha;
      estado.nome = arquivo.name;
      estado.exemplo = false;
      const m = planilha.mapa;
      // Se as colunas obrigatórias foram reconhecidas, vai direto para o painel
      if (m.data !== undefined && m.titulo !== undefined && m.receita !== undefined && aplicarMapa(m)) return;
      montarTelaColunas();
    } catch (e) {
      mostrarErro("erro-arquivo", e.message || "Não consegui ler esse arquivo.");
    } finally {
      $("soltar").classList.remove("lendo");
      $("arquivo").value = "";
    }
  }

  $("arquivo").addEventListener("change", (e) => abrirArquivo(e.target.files[0]));

  const zona = $("soltar");
  ["dragenter", "dragover"].forEach((ev) => zona.addEventListener(ev, (e) => { e.preventDefault(); zona.classList.add("arrastando"); }));
  ["dragleave", "drop"].forEach((ev) => zona.addEventListener(ev, () => zona.classList.remove("arrastando")));
  zona.addEventListener("drop", (e) => { e.preventDefault(); abrirArquivo(e.dataTransfer.files[0]); });
  // Evita que soltar o arquivo fora da caixa abra ele no navegador
  window.addEventListener("dragover", (e) => e.preventDefault());
  window.addEventListener("drop", (e) => e.preventDefault());

  $("usar-exemplo").addEventListener("click", () => {
    estado.planilha = V.separar(V.gerarExemplo());
    estado.nome = "Loja de exemplo";
    estado.exemplo = true;
    aplicarMapa(estado.planilha.mapa);
  });

  function voltarAoInicio() {
    estado.planilha = null;
    estado.pedidos = [];
    mostrarTela("inicio");
  }
  $("trocar").addEventListener("click", voltarAoInicio);
  $("enviar-meu").addEventListener("click", voltarAoInicio);
  $("voltar").addEventListener("click", voltarAoInicio);
  $("ajustar").addEventListener("click", montarTelaColunas);

  // ── Conferir colunas ────────────────────────
  const ORDEM_CAMPOS = ["data", "titulo", "receita", "unidades", "tarifa", "frete", "estado", "id", "sku"];
  const DICAS = {
    tarifa: "Comissão e taxas cobradas por venda",
    frete: "Só o frete que você paga",
    estado: "Para separar vendas canceladas",
    id: "Para contar pedidos com mais de um item",
  };

  function montarTelaColunas() {
    const { cabecalhos, linhas, mapa } = estado.planilha;
    $("colunas-resumo").textContent =
      `Encontrei ${linhas.length} linha(s) e ${cabecalhos.filter(Boolean).length} coluna(s) em “${estado.nome}”. ` +
      "Diga qual coluna é cada informação. Só as três primeiras são obrigatórias.";

    const lista = $("lista-colunas");
    lista.innerHTML = "";
    for (const campo of ORDEM_CAMPOS) {
      const regra = V.CAMPOS[campo];
      const linha = document.createElement("div");
      linha.className = "coluna";

      const nome = document.createElement("label");
      nome.className = "coluna__nome";
      nome.htmlFor = "col-" + campo;
      nome.textContent = regra.nome + (regra.obrigatorio ? " *" : "");
      if (DICAS[campo]) {
        const s = document.createElement("small");
        s.textContent = DICAS[campo];
        nome.appendChild(s);
      }

      const direita = document.createElement("div");
      const select = document.createElement("select");
      select.id = "col-" + campo;
      select.dataset.campo = campo;
      select.add(new Option(regra.obrigatorio ? "Escolha a coluna" : "Não tenho essa coluna", ""));
      cabecalhos.forEach((c, i) => { if (c) select.add(new Option(c, i)); });
      select.value = mapa[campo] !== undefined ? String(mapa[campo]) : "";

      const exemplo = document.createElement("span");
      exemplo.className = "coluna__exemplo";
      const atualizarExemplo = () => {
        const i = select.value === "" ? -1 : +select.value;
        const valor = i < 0 ? "" : (linhas.find((l) => String(l[i] ?? "").trim() !== "") || [])[i];
        exemplo.textContent = i < 0 ? "" : "ex: " + (valor === undefined || valor === "" ? "(vazio)" : String(valor));
      };
      select.addEventListener("change", atualizarExemplo);
      atualizarExemplo();

      direita.append(select, exemplo);
      linha.append(nome, direita);
      lista.appendChild(linha);
    }
    mostrarErro("erro-colunas", "");
    mostrarTela("colunas");
  }

  $("form-colunas").addEventListener("submit", (e) => {
    e.preventDefault();
    const mapa = {};
    for (const s of $("lista-colunas").querySelectorAll("select")) if (s.value !== "") mapa[s.dataset.campo] = +s.value;
    const faltando = ORDEM_CAMPOS.filter((c) => V.CAMPOS[c].obrigatorio && mapa[c] === undefined);
    if (faltando.length) {
      mostrarErro("erro-colunas", "Escolha a coluna de: " + faltando.map((c) => V.CAMPOS[c].nome.toLowerCase()).join(", ") + ".");
      return;
    }
    if (!aplicarMapa(mapa, true)) {
      mostrarErro("erro-colunas", "Nenhuma linha tinha data e valor que eu conseguisse entender. Confira se escolheu as colunas certas.");
    }
  });

  /** Monta os pedidos e abre o painel. Retorna false se nenhuma linha serviu. */
  function aplicarMapa(mapa, vindoDaTelaDeColunas) {
    const { pedidos, ignoradas } = V.montarPedidos(estado.planilha.linhas, mapa);
    if (!pedidos.length) return false;
    // Muitas linhas ignoradas costuma ser sinal de coluna errada: deixa a pessoa conferir
    if (!vindoDaTelaDeColunas && ignoradas > pedidos.length) return false;
    estado.planilha.mapa = mapa;
    estado.pedidos = pedidos;
    estado.ignoradas = ignoradas;
    estado.historico = [];
    $("mensagens").innerHTML = "";

    const dias = (pedidos[pedidos.length - 1].data - pedidos[0].data) / 86400000;
    estado.dias = dias >= 29 ? 30 : 0;
    $("nome-arquivo").textContent = estado.nome;
    $("aviso-exemplo").hidden = !estado.exemplo;
    mostrarTela("painel");
    desenhar();
    return true;
  }

  // ── Período ─────────────────────────────────
  for (const b of document.querySelectorAll(".periodo__botoes button")) {
    b.addEventListener("click", () => {
      estado.dias = +b.dataset.dias;
      desenhar();
    });
  }

  const dataCurta = (d) => d.toLocaleDateString("pt-BR", { day: "numeric", month: "short", year: "numeric" }).replace(/ de /g, " ");

  // ── Painel ──────────────────────────────────
  function desenhar() {
    for (const b of document.querySelectorAll(".periodo__botoes button")) {
      b.setAttribute("aria-pressed", String(+b.dataset.dias === estado.dias));
    }
    const corte = V.recortar(estado.pedidos, estado.dias);
    const resumo = V.resumir(corte.atual);
    const anterior = V.resumir(corte.anterior);
    const temAnterior = !!corte.temAnterior && anterior.pedidos > 0;
    const produtos = V.porProduto(corte.atual);
    const produtosAnteriores = temAnterior ? V.porProduto(corte.anterior) : [];
    const passo = V.passoIdeal(corte.inicio, corte.fim);
    const serie = V.serie(corte.atual, corte.inicio, corte.fim, passo);
    const diasSemana = V.porDiaDaSemana(corte.atual, corte.inicio, corte.fim);

    let texto = `${dataCurta(corte.inicio)} – ${dataCurta(corte.fim)}`;
    if (estado.dias) texto += temAnterior ? ` · comparado com os ${estado.dias} dias anteriores` : " · a planilha não cobre o período anterior para comparar";
    if (estado.ignoradas) texto += ` · ${estado.ignoradas} linha(s) sem data ou valor foram ignoradas`;
    $("periodo-texto").textContent = texto;

    desenharNumeros(resumo, temAnterior ? anterior : null);
    desenharAlertas(V.gerarAlertas({ resumo, anterior, temAnterior, produtos, produtosAnteriores, diasSemana, dias: estado.dias }));
    estado.produtos = produtos;
    desenharTabela();
    // Os gráficos vêm por último: o de linhas mede a altura que sobrou ao lado dos alertas
    estado.grafico = { serie, passo, diasSemana };
    desenharGraficos();
    estado.contexto = V.contextoParaIA({ resumo, anterior, temAnterior, produtos, diasSemana, serieDados: serie, inicio: corte.inicio, fim: corte.fim });
  }

  function desenharNumeros(r, a) {
    const comparar = (atual, antes, piorSeSobe) => {
      if (!a) return "";
      const v = V.variacao(atual, antes);
      if (v === null) return "";
      if (Math.abs(v) < 0.005) return "igual ao período anterior";
      const subiu = v > 0;
      const bom = piorSeSobe ? !subiu : subiu;
      return `<span class="${bom ? "sobe" : "desce"}">${subiu ? "▲" : "▼"} ${pct(Math.abs(v), Math.abs(v) < 0.1 ? 1 : 0)}</span> vs. anterior`;
    };
    const pontos = (atual, antes) => {
      if (!a) return "";
      const d = (atual - antes) * 100;
      if (Math.abs(d) < 0.05) return "igual ao período anterior";
      const txt = Math.abs(d).toLocaleString("pt-BR", { maximumFractionDigits: 1 }) + " p.p.";
      return `<span class="${d > 0 ? "sobe" : "desce"}">${d > 0 ? "▲" : "▼"} ${txt}</span> vs. anterior`;
    };

    const cartoes = [
      ["Faturamento bruto", real(r.bruto), comparar(r.bruto, a && a.bruto)],
      ["Receita líquida", real(r.liquido), comparar(r.liquido, a && a.liquido), true],
      ["Margem após tarifas", pct(r.margem, 1), pontos(r.margem, a && a.margem)],
      ["Pedidos", r.pedidos.toLocaleString("pt-BR"), comparar(r.pedidos, a && a.pedidos)],
      ["Ticket médio", real(r.ticket), comparar(r.ticket, a && a.ticket)],
      ["Cancelamentos", pct(r.taxaCancelamento, 1), r.cancelados ? `${r.cancelados} ${r.cancelados === 1 ? "pedido" : "pedidos"} · ${real(r.valorCancelado)}` : "nenhum no período"],
    ];
    $("numeros").innerHTML = cartoes
      .map(([rotulo, valor, extra, destaque]) => `
        <div class="numero${destaque ? " numero--destaque" : ""}">
          <p class="numero__rotulo">${rotulo}</p>
          <p class="numero__valor">${valor}</p>
          <p class="numero__comparacao">${extra || "&nbsp;"}</p>
        </div>`)
      .join("");
  }

  function desenharGraficos() {
    if (!estado.grafico) return;
    V.graficos.linhas($("grafico-linhas"), estado.grafico.serie, estado.grafico.passo);
    V.graficos.barras($("grafico-barras"), estado.grafico.diasSemana);
  }

  let esperaRedimensionar;
  let larguraAnterior = window.innerWidth;
  window.addEventListener("resize", () => {
    if (window.innerWidth === larguraAnterior) return; // no celular a barra de endereço dispara resize sem mudar a largura
    larguraAnterior = window.innerWidth;
    clearTimeout(esperaRedimensionar);
    esperaRedimensionar = setTimeout(() => { if (!$("tela-painel").hidden) desenharGraficos(); }, 150);
  });

  function desenharAlertas(alertas) {
    const ul = $("alertas");
    ul.innerHTML = "";
    if (!alertas.length) {
      const li = document.createElement("li");
      li.className = "vazio";
      li.textContent = "Sem vendas suficientes neste período para tirar conclusões.";
      ul.appendChild(li);
      return;
    }
    for (const a of alertas) {
      const li = document.createElement("li");
      li.className = "alerta alerta--" + a.tipo;
      li.textContent = a.texto;
      ul.appendChild(li);
    }
  }

  // ── Tabela de produtos ──────────────────────
  function desenharTabela() {
    const busca = V.normalizar($("busca").value);
    const { campo, desc } = estado.ordem;
    let lista = estado.produtos.filter((p) => !busca || V.normalizar(p.titulo + " " + p.sku).includes(busca));
    lista = [...lista].sort((a, b) => {
      const r = campo === "titulo" ? a.titulo.localeCompare(b.titulo, "pt-BR") : a[campo] - b[campo];
      return desc ? -r : r;
    });

    const margemMedia = estado.produtos.reduce((s, p) => s + p.bruto, 0)
      ? estado.produtos.reduce((s, p) => s + p.liquido, 0) / estado.produtos.reduce((s, p) => s + p.bruto, 0)
      : 0;

    const corpo = document.querySelector("#tabela tbody");
    corpo.innerHTML = "";
    for (const p of lista) {
      const tr = document.createElement("tr");
      const tdProduto = document.createElement("td");
      tdProduto.className = "produto";
      tdProduto.textContent = p.titulo;
      if (p.sku) {
        const s = document.createElement("span");
        s.className = "sku";
        s.textContent = p.sku;
        tdProduto.appendChild(s);
      }
      tr.appendChild(tdProduto);
      for (const valor of [p.unidades.toLocaleString("pt-BR"), real(p.bruto), real(p.custos), real(p.liquido)]) {
        const td = document.createElement("td");
        td.className = "num";
        td.textContent = valor;
        tr.appendChild(td);
      }
      const tdMargem = document.createElement("td");
      tdMargem.className = "num";
      const baixa = p.margem < margemMedia * 0.75;
      tdMargem.innerHTML = `<span class="margem${baixa ? " margem--baixa" : ""}"><span class="margem__barra"><span style="width:${Math.max(0, Math.min(1, p.margem)) * 100}%"></span></span>${pct(p.margem)}</span>`;
      tr.appendChild(tdMargem);
      corpo.appendChild(tr);
    }

    for (const th of document.querySelectorAll("#tabela th")) {
      if (th.dataset.ordem === campo) th.setAttribute("aria-sort", desc ? "descending" : "ascending");
      else th.removeAttribute("aria-sort");
    }

    const total = estado.produtos.length;
    $("tabela-rodape").textContent = !total
      ? "Nenhuma venda neste período."
      : busca
        ? `${lista.length} de ${total} produto(s)`
        : `${total} produto(s) vendido(s) no período. Margem em vermelho: bem abaixo da média da loja (${pct(margemMedia)}).`;
  }

  $("busca").addEventListener("input", desenharTabela);
  for (const th of document.querySelectorAll("#tabela th")) {
    th.tabIndex = 0;
    const ordenar = () => {
      const campo = th.dataset.ordem;
      estado.ordem = { campo, desc: estado.ordem.campo === campo ? !estado.ordem.desc : campo !== "titulo" };
      desenharTabela();
    };
    th.addEventListener("click", ordenar);
    th.addEventListener("keydown", (e) => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); ordenar(); } });
  }

  // ── IA ──────────────────────────────────────
  function atualizarIA() {
    const ligada = !!guardar.ler(CHAVE_IA);
    $("ia-chave").hidden = ligada;
    $("ia-conversa").hidden = !ligada;
    $("estado-ia").textContent = ligada ? "IA ligada" : "IA desligada";
    $("estado-ia").classList.toggle("ligada", ligada);
  }

  $("form-chave").addEventListener("submit", (e) => {
    e.preventDefault();
    const chave = $("chave").value.trim();
    if (!chave) return;
    guardar.gravar(CHAVE_IA, chave);
    $("chave").value = "";
    mostrarErro("erro-ia", "");
    atualizarIA();
    $("pergunta").focus();
  });

  $("desligar-ia").addEventListener("click", () => {
    guardar.apagar(CHAVE_IA);
    estado.historico = [];
    $("mensagens").innerHTML = "";
    atualizarIA();
  });

  function adicionarMensagem(tipo, conteudo, html) {
    const div = document.createElement("div");
    div.className = "mensagem mensagem--" + tipo;
    if (html) div.innerHTML = conteudo;
    else div.textContent = conteudo;
    $("mensagens").appendChild(div);
    return div;
  }

  let esperandoIA = false;
  async function perguntar(texto) {
    texto = texto.trim();
    if (!texto || esperandoIA) return;
    esperandoIA = true;
    $("pergunta").value = "";
    for (const b of document.querySelectorAll("#form-pergunta button, #sugestoes button")) b.disabled = true;

    adicionarMensagem("pessoa", texto);
    const pensando = adicionarMensagem("ia", "Analisando os números…");
    pensando.classList.add("mensagem--pensando");
    try {
      const resposta = await V.ia.perguntar(guardar.ler(CHAVE_IA), estado.contexto, estado.historico, texto);
      pensando.remove();
      adicionarMensagem("ia", V.ia.formatarResposta(resposta), true);
      estado.historico.push({ role: "user", content: texto }, { role: "assistant", content: resposta });
    } catch (e) {
      pensando.remove();
      adicionarMensagem("erro", e.message || "Algo deu errado ao falar com a IA.");
      if (e.message && e.message.includes("inválida")) {
        guardar.apagar(CHAVE_IA);
        atualizarIA();
        mostrarErro("erro-ia", e.message);
      }
    } finally {
      esperandoIA = false;
      for (const b of document.querySelectorAll("#form-pergunta button, #sugestoes button")) b.disabled = false;
    }
  }

  $("form-pergunta").addEventListener("submit", (e) => { e.preventDefault(); perguntar($("pergunta").value); });
  for (const b of document.querySelectorAll("#sugestoes button")) b.addEventListener("click", () => perguntar(b.textContent));

  atualizarIA();
})();
