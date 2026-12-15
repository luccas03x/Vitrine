/*
 * Testes da leitura e da análise. Rode na raiz do projeto com:
 *   node --test
 * (precisa do Node 18 ou superior; não precisa instalar nada)
 */
const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");

for (const arquivo of ["leitor", "analise", "exemplo"]) require(path.join(__dirname, "../docs/js", arquivo + ".js"));
const V = globalThis.Vitrine;

/** Pedidos da loja de exemplo, com "hoje" fixo para o teste dar sempre o mesmo resultado. */
function pedidosDoExemplo() {
  const planilha = V.separar(V.gerarExemplo(new Date(2026, 11, 14)));
  return V.montarPedidos(planilha.linhas, planilha.mapa).pedidos;
}

const perto = (a, b) => assert.ok(Math.abs(a - b) < 0.005, `${a} deveria ser ${b}`);

// ── Números e datas ─────────────────────────
test("lerNumero entende os formatos brasileiro e americano", () => {
  assert.equal(V.lerNumero("R$ 1.234,56"), 1234.56);
  assert.equal(V.lerNumero("-15,30"), -15.3);
  assert.equal(V.lerNumero("1,234.56"), 1234.56);
  assert.equal(V.lerNumero("1.234"), 1234);
  assert.equal(V.lerNumero("12.5"), 12.5);
  assert.equal(V.lerNumero("(10,00)"), -10);
  assert.equal(V.lerNumero(42), 42);
  assert.ok(Number.isNaN(V.lerNumero("")));
  assert.ok(Number.isNaN(V.lerNumero("abc")));
});

test("lerData entende os formatos mais comuns", () => {
  const igual = (d, ano, mes, dia, hora = 0, min = 0) =>
    assert.deepEqual([d.getFullYear(), d.getMonth() + 1, d.getDate(), d.getHours(), d.getMinutes()], [ano, mes, dia, hora, min]);
  igual(V.lerData("15/11/2026"), 2026, 11, 15);
  igual(V.lerData("15/11/2026 14:32"), 2026, 11, 15, 14, 32);
  igual(V.lerData("2026-11-15T08:05:00"), 2026, 11, 15, 8, 5);
  igual(V.lerData("15 de novembro de 2026 14:32 hs."), 2026, 11, 15, 14, 32);
  igual(V.lerData("3 de março de 2026"), 2026, 3, 3);
  igual(V.lerData(46341), 2026, 11, 15); // número de série do Excel
  assert.equal(V.lerData("31/02/2026"), null);
  assert.equal(V.lerData("ontem"), null);
});

// ── CSV ─────────────────────────────────────
test("lerCSV detecta o separador e respeita aspas", () => {
  const linhas = V.lerCSV('﻿produto;valor\n"Caneca; azul";39,90\r\n"Diz ""oi""";10\n\n');
  assert.deepEqual(linhas, [["produto", "valor"], ["Caneca; azul", "39,90"], ['Diz "oi"', "10"]]);
  assert.deepEqual(V.lerCSV("a,b\n1,2"), [["a", "b"], ["1", "2"]]);
});

// ── Colunas ─────────────────────────────────
test("detectarColunas reconhece o relatório do Mercado Livre", () => {
  const cab = [
    "N.º de venda", "Data da venda", "Estado", "Unidades", "Receita por produtos (BRL)",
    "Tarifa de venda e impostos (BRL)", "Receita por envio (BRL)", "Tarifas de envio (BRL)",
    "Total (BRL)", "SKU", "# de anúncio", "Título do anúncio",
  ];
  assert.deepEqual(V.detectarColunas(cab), {
    id: 0, data: 1, estado: 2, unidades: 3, receita: 4, tarifa: 5, frete: 7, sku: 9, titulo: 11,
  });
});

test("detectarColunas reconhece a planilha modelo", () => {
  const texto = fs.readFileSync(path.join(__dirname, "../docs/modelo-vendas.csv"), "utf8");
  const { mapa } = V.separar(V.lerCSV(texto));
  assert.deepEqual(mapa, { id: 0, data: 1, titulo: 2, sku: 3, unidades: 4, receita: 5, tarifa: 6, frete: 7, estado: 8 });
});

test("separar pula as linhas de título antes do cabeçalho", () => {
  const { cabecalhos, linhas } = V.separar([["Relatório de vendas"], ["Período: novembro"], ["Data", "Produto", "Valor"], ["01/11/2026", "Caneca", "10"]]);
  assert.deepEqual(cabecalhos, ["Data", "Produto", "Valor"]);
  assert.equal(linhas.length, 1);
});

// ── XLSX ────────────────────────────────────
test("lerXLSX lê um arquivo .xlsx de verdade", async () => {
  const bytes = fs.readFileSync(path.join(__dirname, "planilha-teste.xlsx"));
  const linhas = await V.lerXLSX(bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength));
  const { cabecalhos, linhas: dados, mapa } = V.separar(linhas);
  assert.equal(cabecalhos[0], "N.º de venda");
  assert.equal(dados.length, 3);
  assert.equal(dados[0][11], "Fone & cabo <kit>"); // texto com caracteres especiais
  const { pedidos, ignoradas } = V.montarPedidos(dados, mapa);
  assert.equal(ignoradas, 0);
  assert.equal(pedidos.length, 3);
  assert.equal(pedidos[1].data.getDate(), 4); // data gravada como data do Excel
});

// ── Análise ─────────────────────────────────
function pedidosDeTeste() {
  const linhas = [
    ["1", "01/11/2026", "Caneca", "2", "100,00", "-20,00", "0", "Entregue"],
    ["2", "02/11/2026", "Caneca", "1", "50,00", "-10,00", "0", "Entregue"],
    ["3", "02/11/2026", "Jogo americano", "1", "200,00", "-30,00", "-20,00", "Entregue"],
    ["4", "03/11/2026", "Caneca", "1", "50,00", "-10,00", "0", "Cancelada"],
    ["5", "data ruim", "Caneca", "1", "50,00", "0", "0", "Entregue"],
  ];
  const mapa = { id: 0, data: 1, titulo: 2, unidades: 3, receita: 4, tarifa: 5, frete: 6, estado: 7 };
  return V.montarPedidos(linhas, mapa);
}

test("montarPedidos ignora linhas sem data e marca cancelamentos", () => {
  const { pedidos, ignoradas } = pedidosDeTeste();
  assert.equal(ignoradas, 1);
  assert.equal(pedidos.length, 4);
  assert.equal(pedidos.filter((p) => p.cancelado).length, 1);
  assert.equal(pedidos[0].tarifa, 20); // custo sempre positivo
});

test("resumir calcula os totais sem contar os cancelados", () => {
  const r = V.resumir(pedidosDeTeste().pedidos);
  perto(r.bruto, 350);
  perto(r.tarifas, 60);
  perto(r.frete, 20);
  perto(r.liquido, 270);
  perto(r.margem, 270 / 350);
  assert.equal(r.pedidos, 3);
  assert.equal(r.unidades, 4);
  perto(r.ticket, 350 / 3);
  assert.equal(r.cancelados, 1);
  perto(r.taxaCancelamento, 0.25);
});

test("porProduto agrupa e ordena pela receita líquida", () => {
  const lista = V.porProduto(pedidosDeTeste().pedidos);
  assert.deepEqual(lista.map((p) => p.titulo), ["Jogo americano", "Caneca"]);
  perto(lista[0].liquido, 150);
  perto(lista[1].liquido, 120);
  assert.equal(lista[1].unidades, 3);
  perto(lista[0].participacao + lista[1].participacao, 1);
});

test("recortar separa o período atual e o anterior", () => {
  const pedidos = pedidosDoExemplo();
  const c = V.recortar(pedidos, 30);
  assert.ok(c.temAnterior);
  assert.equal(c.fim.getDate(), 13);
  assert.equal(c.inicio.getDate(), 14);
  assert.equal(c.inicio.getMonth(), 10);
  assert.ok(c.atual.every((p) => p.data >= c.inicio));
  assert.ok(c.anterior.every((p) => p.data < c.inicio));
  const tudo = V.recortar(pedidos, 0);
  assert.equal(tudo.atual.length, pedidos.length);
  assert.equal(tudo.anterior.length, 0);
});

test("serie preenche os dias sem venda com zero", () => {
  const { pedidos } = pedidosDeTeste();
  const s = V.serie(pedidos, new Date(2026, 9, 30), new Date(2026, 10, 3), "dia");
  assert.equal(s.length, 5);
  assert.deepEqual(s.map((p) => Math.round(p.bruto)), [0, 0, 100, 250, 0]); // o cancelado do dia 3 não conta
});

test("os alertas apontam o produto que parou de vender e a margem baixa", () => {
  const pedidos = pedidosDoExemplo();
  const c = V.recortar(pedidos, 30);
  const resumo = V.resumir(c.atual);
  const alertas = V.gerarAlertas({
    resumo,
    anterior: V.resumir(c.anterior),
    temAnterior: true,
    produtos: V.porProduto(c.atual),
    produtosAnteriores: V.porProduto(c.anterior),
    diasSemana: V.porDiaDaSemana(c.atual, c.inicio, c.fim),
    dias: 30,
  });
  const textos = alertas.map((a) => a.texto).join("\n");
  assert.match(textos, /parou de vender.*Kit 3 películas/);
  assert.match(textos, /Película de vidro 3D.*só sobra/);
});

test("o resumo para a IA não leva pedido por pedido", () => {
  const { pedidos } = pedidosDeTeste();
  const resumo = V.resumir(pedidos);
  const texto = V.contextoParaIA({
    resumo, anterior: resumo, temAnterior: false,
    produtos: V.porProduto(pedidos),
    diasSemana: V.porDiaDaSemana(pedidos, new Date(2026, 10, 1), new Date(2026, 10, 3)),
    serieDados: [], inicio: new Date(2026, 10, 1), fim: new Date(2026, 10, 3),
  });
  assert.match(texto, /Faturamento bruto: R\$\s350,00/);
  assert.doesNotMatch(texto, /Entregue|Cancelada/); // status de pedidos individuais não aparecem
});
