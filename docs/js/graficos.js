/*
 * Gráficos em SVG feitos à mão, sem biblioteca.
 * - linhas(): faturamento bruto e receita líquida ao longo do tempo, com
 *   destaque do ponto mais próximo do mouse (ou do dedo, no celular).
 * - barras(): receita líquida média por dia da semana.
 */
(function () {
  "use strict";
  const V = (globalThis.Vitrine = globalThis.Vitrine || {});
  const NS = "http://www.w3.org/2000/svg";

  function el(nome, attrs = {}, pai) {
    const e = document.createElementNS(NS, nome);
    for (const [k, v] of Object.entries(attrs)) e.setAttribute(k, v);
    if (pai) pai.appendChild(e);
    return e;
  }

  /** Valores "redondos" para o eixo: 0, 500, 1.000, 1.500... */
  function escala(maximo, partes = 5) {
    if (maximo <= 0) return { topo: 1, passo: 0.25 };
    const bruto = maximo / partes;
    const base = Math.pow(10, Math.floor(Math.log10(bruto)));
    const passo = [1, 2, 2.5, 5, 10].map((m) => m * base).find((p) => p >= bruto);
    return { topo: Math.ceil(maximo / passo) * passo, passo };
  }

  function curto(n) {
    if (Math.abs(n) >= 1e6) return (n / 1e6).toLocaleString("pt-BR", { maximumFractionDigits: 1 }) + " mi";
    if (Math.abs(n) >= 1e3) return (n / 1e3).toLocaleString("pt-BR", { maximumFractionDigits: 1 }) + " mil";
    return n.toLocaleString("pt-BR", { maximumFractionDigits: 0 });
  }

  const MESES = ["jan", "fev", "mar", "abr", "mai", "jun", "jul", "ago", "set", "out", "nov", "dez"];
  function rotuloData(d, passo) {
    if (passo === "mes") return MESES[d.getMonth()] + "/" + String(d.getFullYear()).slice(2);
    return d.getDate() + " " + MESES[d.getMonth()];
  }

  /**
   * Gráfico de linhas.
   * pontos: [{ data, bruto, liquido, pedidos }]
   */
  function linhas(caixa, pontos, passo) {
    caixa.innerHTML = "";
    if (!pontos.length) return;

    const largura = Math.max(caixa.clientWidth, 280);
    // No computador o gráfico ocupa a altura que sobra no bloco (ele fica ao lado dos alertas)
    const altura = Math.max(largura < 560 ? 220 : 260, Math.min(caixa.clientHeight, 520));
    const m = { topo: 16, direita: 12, baixo: 28, esquerda: 52 };
    const w = largura - m.esquerda - m.direita;
    const h = altura - m.topo - m.baixo;

    const maior = Math.max(...pontos.map((p) => Math.max(p.bruto, p.liquido)));
    const menor = Math.min(0, ...pontos.map((p) => p.liquido));
    const { topo, passo: passoY } = escala(maior);
    const base = menor < 0 ? -Math.ceil(-menor / passoY) * passoY : 0;

    const x = (i) => m.esquerda + (pontos.length === 1 ? w / 2 : (i / (pontos.length - 1)) * w);
    const y = (v) => m.topo + h - ((v - base) / (topo - base)) * h;

    const svg = el("svg", { viewBox: `0 0 ${largura} ${altura}`, width: largura, height: altura, role: "img" });
    svg.setAttribute("aria-label", "Gráfico de faturamento bruto e receita líquida no período");

    // Grade e eixo Y
    for (let v = base; v <= topo + 1e-9; v += passoY) {
      el("line", { x1: m.esquerda, x2: m.esquerda + w, y1: y(v), y2: y(v), class: v === 0 ? "eixo" : "grade" }, svg);
      const t = el("text", { x: m.esquerda - 8, y: y(v) + 4, "text-anchor": "end", class: "rotulo" }, svg);
      t.textContent = curto(v);
    }

    // Eixo X: no máximo ~7 rótulos
    const salto = Math.max(1, Math.ceil(pontos.length / (largura < 560 ? 4 : 7)));
    pontos.forEach((p, i) => {
      if (i % salto !== 0) return;
      const t = el("text", { x: x(i), y: altura - 8, "text-anchor": "middle", class: "rotulo" }, svg);
      t.textContent = rotuloData(p.data, passo);
    });

    // Área e linhas
    const caminho = (campo) => pontos.map((p, i) => `${i ? "L" : "M"}${x(i).toFixed(1)},${y(p[campo]).toFixed(1)}`).join("");
    el("path", { d: `${caminho("bruto")}L${x(pontos.length - 1)},${y(base)}L${x(0)},${y(base)}Z`, class: "area" }, svg);
    el("path", { d: caminho("bruto"), class: "linha-bruto" }, svg);
    el("path", { d: caminho("liquido"), class: "linha-liquido" }, svg);

    // Destaque ao passar o mouse
    const guia = el("line", { y1: m.topo, y2: m.topo + h, class: "guia", visibility: "hidden" }, svg);
    const pBruto = el("circle", { r: 4, class: "ponto-bruto", visibility: "hidden" }, svg);
    const pLiq = el("circle", { r: 4, class: "ponto-liquido", visibility: "hidden" }, svg);
    caixa.appendChild(svg);

    const dica = document.createElement("div");
    dica.className = "dica";
    dica.hidden = true;
    caixa.appendChild(dica);

    const real = V.formatar.real;
    function mostrar(evento) {
      const r = svg.getBoundingClientRect();
      const px = ((evento.clientX - r.left) / r.width) * largura;
      const i = Math.max(0, Math.min(pontos.length - 1, Math.round(((px - m.esquerda) / w) * (pontos.length - 1))));
      const p = pontos[i];
      for (const [c, v] of [[pBruto, p.bruto], [pLiq, p.liquido]]) {
        c.setAttribute("cx", x(i)); c.setAttribute("cy", y(v)); c.setAttribute("visibility", "visible");
      }
      guia.setAttribute("x1", x(i)); guia.setAttribute("x2", x(i)); guia.setAttribute("visibility", "visible");

      const titulo =
        passo === "semana" ? "Semana de " + p.data.toLocaleDateString("pt-BR")
        : passo === "mes" ? p.data.toLocaleDateString("pt-BR", { month: "long", year: "numeric" })
        : p.data.toLocaleDateString("pt-BR", { weekday: "short", day: "2-digit", month: "2-digit" });
      dica.innerHTML = "";
      const linhasDica = [
        ["", titulo],
        ["bruto", "Bruto " + real(p.bruto)],
        ["liquido", "Líquido " + real(p.liquido)],
        ["", p.pedidos + (p.pedidos === 1 ? " pedido" : " pedidos")],
      ];
      for (const [classe, texto] of linhasDica) {
        const d = document.createElement("div");
        if (classe) d.className = classe;
        d.textContent = texto;
        dica.appendChild(d);
      }
      dica.hidden = false;
      const esquerda = (x(i) / largura) * r.width;
      dica.style.left = Math.min(Math.max(esquerda, 70), r.width - 70) + "px";
    }
    function esconder() {
      dica.hidden = true;
      for (const e of [guia, pBruto, pLiq]) e.setAttribute("visibility", "hidden");
    }
    svg.addEventListener("pointermove", mostrar);
    svg.addEventListener("pointerdown", mostrar);
    svg.addEventListener("pointerleave", esconder);
  }

  /**
   * Barras horizontais simples, feitas com SVG.
   * dados: [{ dia, media }]
   */
  function barras(caixa, dados) {
    caixa.innerHTML = "";
    const largura = Math.max(caixa.clientWidth, 240);
    const alturaBarra = 22;
    const espaco = 8;
    const esquerda = 72;
    const direita = 84;
    const altura = dados.length * (alturaBarra + espaco);
    const maior = Math.max(...dados.map((d) => d.media), 0) || 1;
    const melhor = dados.reduce((a, b) => (b.media > a.media ? b : a), dados[0]);

    const svg = el("svg", { viewBox: `0 0 ${largura} ${altura}`, width: largura, height: altura, role: "img" });
    svg.setAttribute("aria-label", "Receita líquida média por dia da semana");
    dados.forEach((d, i) => {
      const yy = i * (alturaBarra + espaco);
      const comprimento = Math.max(0, (d.media / maior) * (largura - esquerda - direita));
      const nome = el("text", { x: 0, y: yy + 15, class: "rotulo-barra" }, svg);
      nome.textContent = d.dia;
      el("rect", { x: esquerda, y: yy, width: largura - esquerda - direita, height: alturaBarra, class: "trilho" }, svg);
      el("rect", { x: esquerda, y: yy, width: comprimento, height: alturaBarra, class: d === melhor ? "barra destaque" : "barra" }, svg);
      const valor = el("text", { x: largura, y: yy + 15, "text-anchor": "end", class: "valor-barra" }, svg);
      valor.textContent = V.formatar.real(d.media);
    });
    caixa.appendChild(svg);
  }

  V.graficos = { linhas, barras, escala };
})();
