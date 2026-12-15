/*
 * Dados de exemplo: uma loja fictícia de acessórios para celular, com
 * 6 meses de vendas. Serve para quem abrir o site ver o painel funcionando
 * sem precisar de um relatório de verdade.
 *
 * As linhas são geradas no mesmo formato do relatório do Mercado Livre
 * (inclusive a data por extenso e as tarifas negativas), então o exemplo
 * passa pelo mesmo caminho de leitura que um arquivo enviado.
 *
 * O sorteio usa uma semente fixa: o exemplo sai igual toda vez.
 */
(function () {
  "use strict";
  const V = (globalThis.Vitrine = globalThis.Vitrine || {});

  /** Gerador de números aleatórios com semente (mulberry32). */
  function sorteador(semente) {
    return function () {
      semente |= 0;
      semente = (semente + 0x6d2b79f5) | 0;
      let t = Math.imul(semente ^ (semente >>> 15), 1 | semente);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }

  // [título, SKU, preço, vendas por dia (média), tendência]
  // tendência: "sobe", "desce" (some nos últimos 30 dias) ou "" (estável)
  const PRODUTOS = [
    ["Capinha antiimpacto para iPhone 15", "CAP-IP15", 39.9, 3.2, "sobe"],
    ["Película de vidro 3D para Galaxy S24", "PEL-S24", 14.9, 2.6, ""],
    ["Carregador turbo USB-C 25W", "CAR-25W", 69.9, 1.6, ""],
    ["Cabo USB-C reforçado 2 m", "CAB-C2M", 29.9, 1.9, ""],
    ["Fone bluetooth sem fio com estojo", "FON-TWS", 119.9, 0.9, "sobe"],
    ["Suporte veicular magnético", "SUP-MAG", 49.9, 0.8, ""],
    ["Power bank 10.000 mAh", "PWB-10K", 129.9, 0.55, ""],
    ["Pulseira de silicone para smartwatch", "PUL-SIL", 24.9, 0.7, ""],
    ["Smartwatch esportivo", "SMW-ESP", 199.9, 0.3, "sobe"],
    ["Kit 3 películas de privacidade", "PEL-PRV3", 34.9, 0.6, "desce"],
    ["Capinha carteira para Moto G84", "CAP-MG84", 44.9, 0.45, ""],
    ["Hub USB-C 4 em 1", "HUB-4E1", 89.9, 0.25, ""],
  ];

  // Peso de cada dia da semana (domingo a sábado)
  const SEMANA = [1.15, 1.25, 1.05, 1.0, 0.95, 0.85, 0.75];
  const MESES = ["janeiro", "fevereiro", "março", "abril", "maio", "junho", "julho", "agosto", "setembro", "outubro", "novembro", "dezembro"];

  /** Sorteio de Poisson: quantas vendas acontecem num dia, dada a média. */
  function poisson(media, aleatorio) {
    const limite = Math.exp(-media);
    let k = 0;
    let p = 1;
    do { k++; p *= aleatorio(); } while (p > limite);
    return k - 1;
  }

  function dataPorExtenso(d) {
    const hh = String(d.getHours()).padStart(2, "0");
    const mm = String(d.getMinutes()).padStart(2, "0");
    return `${d.getDate()} de ${MESES[d.getMonth()]} de ${d.getFullYear()} ${hh}:${mm} hs.`;
  }

  function sextaDaBlackFriday(ano) {
    const d = new Date(ano, 10, 30);
    while (d.getDay() !== 5) d.setDate(d.getDate() - 1);
    return d;
  }

  /** Gera as linhas (com cabeçalho) de ~180 dias terminando ontem. */
  function gerarExemplo(hoje = new Date()) {
    const aleatorio = sorteador(20261214);
    const dias = 182;
    const fim = new Date(hoje.getFullYear(), hoje.getMonth(), hoje.getDate() - 1);
    const linhas = [[
      "N.º de venda", "Data da venda", "Estado", "Unidades", "Receita por produtos (BRL)",
      "Tarifa de venda e impostos (BRL)", "Tarifas de envio (BRL)", "Total (BRL)", "SKU", "Título do anúncio",
    ]];
    let numero = 2000004811263000;

    for (let k = dias - 1; k >= 0; k--) {
      const dia = new Date(fim.getFullYear(), fim.getMonth(), fim.getDate() - k);
      const progresso = 1 - k / dias; // 0 no começo, 1 no fim
      const bf = sextaDaBlackFriday(dia.getFullYear());
      const distanciaBF = Math.round((dia - bf) / 86400000);
      const promocao = distanciaBF >= -3 && distanciaBF <= 3 ? 2.4 - Math.abs(distanciaBF) * 0.3 : 1;
      const dezembro = dia.getMonth() === 11 && dia.getDate() <= 22 ? 1.25 : 1;

      for (const [titulo, sku, preco, media, tendencia] of PRODUTOS) {
        let ritmo = media * SEMANA[dia.getDay()] * promocao * dezembro * (0.85 + 0.3 * progresso);
        if (tendencia === "sobe") ritmo *= 0.6 + 0.9 * progresso;
        if (tendencia === "desce") ritmo *= k < 30 ? 0 : 1.4 - progresso;

        const vendas = poisson(Math.max(ritmo, 0), aleatorio);
        for (let v = 0; v < vendas; v++) {
          const unidades = aleatorio() < 0.12 ? 2 : 1;
          const desconto = promocao > 1 ? 0.85 : 1;
          const receita = +(preco * unidades * desconto).toFixed(2);
          // Tarifa simplificada: 14% + custo fixo para itens baratos
          const tarifa = +(receita * 0.14 + (preco < 79 ? 6.25 : 0)).toFixed(2);
          // Acima de R$ 79 o vendedor paga parte do frete
          const frete = preco >= 79 ? +(15 + aleatorio() * 9).toFixed(2) : 0;
          const cancelado = aleatorio() < 0.03;
          const quando = new Date(dia.getFullYear(), dia.getMonth(), dia.getDate(), 8 + Math.floor(aleatorio() * 15), Math.floor(aleatorio() * 60));

          linhas.push([
            String(numero++),
            dataPorExtenso(quando),
            cancelado ? "Cancelada pelo comprador" : "Entregue",
            unidades,
            receita,
            -tarifa,
            -frete,
            cancelado ? 0 : +(receita - tarifa - frete).toFixed(2),
            sku,
            titulo,
          ]);
        }
      }
    }
    return linhas;
  }

  V.gerarExemplo = gerarExemplo;
})();
