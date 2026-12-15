/*
 * Leitura do relatório de vendas.
 *
 * Aceita .csv e .xlsx sem nenhuma biblioteca externa:
 * - CSV: separador detectado sozinho (; , ou tab), com suporte a aspas.
 * - XLSX: um .xlsx é um arquivo .zip com XMLs dentro. Aqui o zip é aberto
 *   "na mão" e descompactado com a DecompressionStream do próprio navegador.
 *
 * Depois de ler, as colunas são reconhecidas pelo nome (detectarColunas),
 * e os textos de valores e datas viram números e datas (lerNumero, lerData).
 */
(function () {
  "use strict";
  const V = (globalThis.Vitrine = globalThis.Vitrine || {});

  // ── Texto ───────────────────────────────────

  /** Minúsculas, sem acentos e sem espaços sobrando. */
  function normalizar(texto) {
    return String(texto ?? "")
      .normalize("NFD")
      .replace(/[̀-ͯ]/g, "")
      .toLowerCase()
      .replace(/\s+/g, " ")
      .trim();
  }

  // ── Números e datas ─────────────────────────

  /**
   * "R$ 1.234,56" → 1234.56 · "-15,30" → -15.3 · "1234.56" → 1234.56
   * Retorna NaN quando não dá para entender.
   */
  function lerNumero(valor) {
    if (typeof valor === "number") return valor;
    let t = String(valor ?? "").trim();
    if (!t) return NaN;
    const negativo = /^\(.*\)$/.test(t) || /^-/.test(t.replace(/[^\d,.\-()]/g, ""));
    t = t.replace(/[^\d,.]/g, "");
    if (!t) return NaN;
    const temVirgula = t.includes(",");
    const temPonto = t.includes(".");
    if (temVirgula && temPonto) {
      // O último separador é o decimal: "1.234,56" ou "1,234.56"
      if (t.lastIndexOf(",") > t.lastIndexOf(".")) t = t.replace(/\./g, "").replace(",", ".");
      else t = t.replace(/,/g, "");
    } else if (temVirgula) {
      t = t.replace(",", ".");
    } else if (temPonto && /^\d{1,3}(\.\d{3})+$/.test(t)) {
      t = t.replace(/\./g, ""); // "1.234" no formato brasileiro = mil duzentos e trinta e quatro
    }
    const n = parseFloat(t);
    return negativo ? -Math.abs(n) : n;
  }

  const MESES = {
    jan: 0, janeiro: 0, fev: 1, fevereiro: 1, mar: 2, marco: 2, abr: 3, abril: 3,
    mai: 4, maio: 4, jun: 5, junho: 5, jul: 6, julho: 6, ago: 7, agosto: 7,
    set: 8, setembro: 8, out: 9, outubro: 9, nov: 10, novembro: 10, dez: 11, dezembro: 11,
  };

  /**
   * Entende os formatos mais comuns de data:
   * - número de série do Excel (ex: 46000)
   * - "15/11/2026", "15/11/2026 14:32", "15-11-26"
   * - "2026-11-15" e "2026-11-15T14:32:00"
   * - "15 de novembro de 2026 14:32 hs." (formato do relatório do Mercado Livre)
   * Retorna null quando não dá para entender.
   */
  function lerData(valor) {
    if (valor instanceof Date) return isNaN(valor) ? null : valor;
    if (typeof valor === "number") {
      // Excel conta os dias a partir de 30/12/1899
      if (valor > 20000 && valor < 80000) {
        const ms = Math.round((valor - 25569) * 86400000);
        const d = new Date(ms);
        return new Date(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate(), d.getUTCHours(), d.getUTCMinutes());
      }
      return null;
    }
    const t = normalizar(valor);
    if (!t) return null;
    let m;

    if (/^\d{5}(\.\d+)?$/.test(t)) return lerData(parseFloat(t));

    // 2026-11-15 ou 2026-11-15T14:32
    if ((m = t.match(/^(\d{4})-(\d{1,2})-(\d{1,2})(?:[t ](\d{1,2}):(\d{2}))?/))) {
      return montar(+m[1], +m[2] - 1, +m[3], m[4], m[5]);
    }
    // 15/11/2026 14:32
    if ((m = t.match(/^(\d{1,2})[/.-](\d{1,2})[/.-](\d{2,4})(?:,?\s+(\d{1,2}):(\d{2}))?/))) {
      let ano = +m[3];
      if (ano < 100) ano += 2000;
      return montar(ano, +m[2] - 1, +m[1], m[4], m[5]);
    }
    // 15 de novembro de 2026 14:32 hs.
    if ((m = t.match(/^(\d{1,2})\s+(?:de\s+)?([a-z]+)\.?\s+(?:de\s+)?(\d{4})(?:[^\d]+(\d{1,2}):(\d{2}))?/))) {
      const mes = MESES[m[2]];
      if (mes === undefined) return null;
      return montar(+m[3], mes, +m[1], m[4], m[5]);
    }
    return null;
  }

  function montar(ano, mes, dia, hora, minuto) {
    const d = new Date(ano, mes, dia, hora ? +hora : 0, minuto ? +minuto : 0);
    // Rejeita datas impossíveis, como 31/02
    if (isNaN(d) || d.getMonth() !== mes || d.getDate() !== dia) return null;
    return d;
  }

  // ── CSV ─────────────────────────────────────

  /** Transforma o texto de um CSV numa lista de linhas (cada linha é uma lista de células). */
  function lerCSV(texto) {
    texto = String(texto).replace(/^﻿/, ""); // tira o BOM que o Excel coloca
    const primeira = texto.split(/\r?\n/, 1)[0];
    const contar = (c) => primeira.split(c).length - 1;
    const sep = [";", ",", "\t"].reduce((a, b) => (contar(b) > contar(a) ? b : a), ";");

    const linhas = [];
    let linha = [];
    let celula = "";
    let entreAspas = false;

    for (let i = 0; i < texto.length; i++) {
      const c = texto[i];
      if (entreAspas) {
        if (c === '"' && texto[i + 1] === '"') { celula += '"'; i++; }
        else if (c === '"') entreAspas = false;
        else celula += c;
      } else if (c === '"') {
        entreAspas = true;
      } else if (c === sep) {
        linha.push(celula); celula = "";
      } else if (c === "\n" || c === "\r") {
        if (c === "\r" && texto[i + 1] === "\n") i++;
        linha.push(celula); linhas.push(linha);
        linha = []; celula = "";
      } else {
        celula += c;
      }
    }
    if (celula !== "" || linha.length) { linha.push(celula); linhas.push(linha); }
    return linhas.filter((l) => l.some((c) => String(c).trim() !== ""));
  }

  // ── XLSX ────────────────────────────────────

  /** Abre um .zip e devolve { "caminho/do/arquivo": Uint8Array (ainda compactado), ... } */
  function listarZip(bytes) {
    const dv = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
    // O "fim do diretório central" fica nos últimos bytes do zip
    let fim = -1;
    for (let i = bytes.length - 22; i >= Math.max(0, bytes.length - 65557); i--) {
      if (dv.getUint32(i, true) === 0x06054b50) { fim = i; break; }
    }
    if (fim < 0) throw new Error("O arquivo não parece ser um .xlsx válido.");

    const total = dv.getUint16(fim + 10, true);
    let p = dv.getUint32(fim + 16, true);
    const arquivos = {};
    const decoder = new TextDecoder();

    for (let k = 0; k < total; k++) {
      if (dv.getUint32(p, true) !== 0x02014b50) break;
      const metodo = dv.getUint16(p + 10, true);
      const tamanho = dv.getUint32(p + 20, true);
      const nLen = dv.getUint16(p + 28, true);
      const eLen = dv.getUint16(p + 30, true);
      const cLen = dv.getUint16(p + 32, true);
      const local = dv.getUint32(p + 42, true);
      const nome = decoder.decode(bytes.subarray(p + 46, p + 46 + nLen));

      const inicio = local + 30 + dv.getUint16(local + 26, true) + dv.getUint16(local + 28, true);
      arquivos[nome] = { metodo, dados: bytes.subarray(inicio, inicio + tamanho) };
      p += 46 + nLen + eLen + cLen;
    }
    return arquivos;
  }

  async function extrair(arquivo) {
    if (!arquivo) return null;
    if (arquivo.metodo === 0) return new TextDecoder().decode(arquivo.dados);
    if (arquivo.metodo !== 8) throw new Error("Compressão do .xlsx não suportada.");
    const fluxo = new Blob([arquivo.dados]).stream().pipeThrough(new DecompressionStream("deflate-raw"));
    return await new Response(fluxo).text();
  }

  function desescapar(t) {
    return t
      .replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&quot;/g, '"').replace(/&apos;/g, "'")
      .replace(/&#(\d+);/g, (_, n) => String.fromCharCode(+n))
      .replace(/&#x([0-9a-f]+);/gi, (_, n) => String.fromCharCode(parseInt(n, 16)))
      .replace(/&amp;/g, "&");
  }

  /** Junta todos os <t>...</t> de um trecho (um texto pode vir dividido em pedaços com formatação). */
  function textos(xml) {
    let r = "";
    for (const m of xml.matchAll(/<t(?:\s[^>]*)?>([\s\S]*?)<\/t>/g)) r += m[1];
    return desescapar(r);
  }

  /** "B" → 1, "AA" → 26 */
  function indiceColuna(letras) {
    let n = 0;
    for (const c of letras) n = n * 26 + (c.charCodeAt(0) - 64);
    return n - 1;
  }

  /** Lê a primeira planilha de um .xlsx e devolve as linhas (lista de listas). */
  async function lerXLSX(buffer) {
    const zip = listarZip(new Uint8Array(buffer));

    // Descobre qual é a primeira aba
    let caminho = null;
    const workbook = await extrair(zip["xl/workbook.xml"]);
    const rels = await extrair(zip["xl/_rels/workbook.xml.rels"]);
    if (workbook && rels) {
      const aba = workbook.match(/<sheet\b[^>]*\br:id="([^"]+)"/);
      if (aba) {
        const rel = [...rels.matchAll(/<Relationship\b[^>]*>/g)]
          .map((m) => m[0])
          .find((r) => r.includes(`Id="${aba[1]}"`));
        const alvo = rel && rel.match(/Target="([^"]+)"/);
        if (alvo) caminho = alvo[1].startsWith("/") ? alvo[1].slice(1) : "xl/" + alvo[1];
      }
    }
    if (!caminho || !zip[caminho]) {
      caminho = Object.keys(zip).filter((n) => /^xl\/worksheets\/[^/]+\.xml$/.test(n)).sort()[0];
    }
    if (!caminho) throw new Error("Não encontrei nenhuma planilha dentro do arquivo.");

    const compartilhados = [];
    const sst = await extrair(zip["xl/sharedStrings.xml"]);
    if (sst) for (const m of sst.matchAll(/<si>([\s\S]*?)<\/si>/g)) compartilhados.push(textos(m[1]));

    const xml = await extrair(zip[caminho]);
    const linhas = [];
    for (const r of xml.matchAll(/<row\b[^>]*>([\s\S]*?)<\/row>/g)) {
      const linha = [];
      for (const c of r[1].matchAll(/<c\b([^>]*?)(?:\/>|>([\s\S]*?)<\/c>)/g)) {
        const attrs = c[1];
        const corpo = c[2] || "";
        const ref = attrs.match(/\br="([A-Z]+)\d+"/);
        const tipo = (attrs.match(/\bt="(\w+)"/) || [])[1];
        const v = (corpo.match(/<v>([\s\S]*?)<\/v>/) || [])[1];
        let valor = "";
        if (tipo === "s") valor = compartilhados[+v] ?? "";
        else if (tipo === "inlineStr") valor = textos(corpo);
        else if (tipo === "str" || tipo === "e") valor = desescapar(v ?? "");
        else if (tipo === "b") valor = v === "1" ? "VERDADEIRO" : "FALSO";
        else if (v !== undefined) valor = Number(v);
        const col = ref ? indiceColuna(ref[1]) : linha.length;
        linha[col] = valor;
      }
      for (let i = 0; i < linha.length; i++) if (linha[i] === undefined) linha[i] = "";
      if (linha.some((x) => String(x).trim() !== "")) linhas.push(linha);
    }
    return linhas;
  }

  // ── Reconhecer colunas ──────────────────────

  /**
   * Para cada campo, os nomes de coluna que ele aceita (do mais específico ao
   * mais genérico) e os que ele recusa. Os nomes do relatório do Mercado Livre
   * vêm primeiro; os outros servem para planilhas montadas à mão.
   */
  const CAMPOS = {
    data: { nome: "Data da venda", obrigatorio: true, aceita: ["data da venda", "data do pedido", "data de venda", "data", "date"] },
    titulo: { nome: "Produto / título do anúncio", obrigatorio: true, aceita: ["titulo do anuncio", "titulo", "produto", "anuncio", "descricao", "item"], recusa: ["sku", "variacao", "id", "#", "numero", "codigo"] },
    receita: { nome: "Valor da venda (produtos)", obrigatorio: true, aceita: ["receita por produtos", "receita por produto", "valor da venda", "valor do produto", "valor total", "preco total", "valor", "receita", "preco", "total"], recusa: ["envio", "frete", "tarifa", "taxa", "liquid", "cancel", "reembolso", "unitario"] },
    id: { nome: "Número do pedido", aceita: ["n.o de venda", "n.º de venda", "no de venda", "numero de venda", "numero do pedido", "n. do pedido", "pedido", "venda", "order"], recusa: ["data", "status", "estado", "valor", "receita"] },
    sku: { nome: "SKU", aceita: ["sku", "codigo do produto", "codigo"] },
    unidades: { nome: "Unidades", aceita: ["unidades", "quantidade", "qtd", "qtde", "quantity"] },
    tarifa: { nome: "Tarifa do marketplace", aceita: ["tarifa de venda", "tarifa", "comissao", "taxa de venda", "taxa"], recusa: ["envio", "frete"] },
    frete: { nome: "Custo de frete", aceita: ["tarifas de envio", "tarifa de envio", "custo de envio", "custo do frete", "frete", "envio"], recusa: ["receita", "forma", "status", "estado", "data", "codigo", "cep", "endereco", "rastreio"] },
    estado: { nome: "Status", aceita: ["estado", "status", "situacao"], recusa: ["envio", "comprador", "endereco", "uf"] },
  };

  function encaixa(cabecalho, padrao) {
    if (padrao.length <= 4) return cabecalho === padrao || cabecalho.split(/[^a-z0-9.#º]+/).includes(padrao);
    return cabecalho.includes(padrao);
  }

  /**
   * Descobre qual coluna é cada campo.
   * Retorna { data: 0, titulo: 3, receita: 7, ... } (campos não achados ficam de fora).
   */
  function detectarColunas(cabecalhos) {
    const nomes = cabecalhos.map(normalizar);
    const usadas = new Set();
    const mapa = {};
    // A ordem importa: campos mais específicos escolhem primeiro
    for (const campo of ["data", "frete", "tarifa", "receita", "unidades", "sku", "titulo", "estado", "id"]) {
      const regra = CAMPOS[campo];
      for (const padrao of regra.aceita) {
        const i = nomes.findIndex(
          (n, k) => n && !usadas.has(k) && encaixa(n, padrao) && !(regra.recusa || []).some((r) => encaixa(n, r))
        );
        if (i >= 0) { mapa[campo] = i; usadas.add(i); break; }
      }
    }
    return mapa;
  }

  /**
   * Relatórios costumam ter linhas de título antes do cabeçalho.
   * Procura, nas primeiras 30 linhas, a que mais parece um cabeçalho.
   */
  function acharCabecalho(linhas) {
    let melhor = 0;
    let pontos = -1;
    for (let i = 0; i < Math.min(linhas.length, 30); i++) {
      const preenchidas = linhas[i].filter((c) => typeof c === "string" && c.trim()).length;
      if (preenchidas < 2) continue;
      const p = Object.keys(detectarColunas(linhas[i])).length;
      if (p > pontos) { pontos = p; melhor = i; }
    }
    return melhor;
  }

  /** Lê um File (do <input> ou do arrastar e soltar) e devolve { cabecalhos, linhas, mapa }. */
  async function lerArquivo(arquivo) {
    const nome = arquivo.name.toLowerCase();
    let linhas;
    if (nome.endsWith(".xlsx")) {
      if (typeof DecompressionStream === "undefined") {
        throw new Error("Este navegador não abre .xlsx. Atualize o navegador ou salve a planilha como .csv.");
      }
      linhas = await lerXLSX(await arquivo.arrayBuffer());
    } else if (nome.endsWith(".csv") || nome.endsWith(".txt")) {
      const bytes = new Uint8Array(await arquivo.arrayBuffer());
      let texto = new TextDecoder("utf-8").decode(bytes);
      // CSV salvo pelo Excel no Windows às vezes vem em Latin-1
      if (texto.includes("�")) texto = new TextDecoder("windows-1252").decode(bytes);
      linhas = lerCSV(texto);
    } else if (nome.endsWith(".xls")) {
      throw new Error("Arquivos .xls (Excel antigo) não são suportados. Abra no Excel e salve como .xlsx ou .csv.");
    } else {
      throw new Error("Envie um arquivo .xlsx ou .csv.");
    }
    return separar(linhas);
  }

  function separar(linhas) {
    if (!linhas.length) throw new Error("A planilha está vazia.");
    const h = acharCabecalho(linhas);
    const cabecalhos = linhas[h].map((c) => String(c ?? "").trim());
    return { cabecalhos, linhas: linhas.slice(h + 1), mapa: detectarColunas(cabecalhos) };
  }

  Object.assign(V, { normalizar, lerNumero, lerData, lerCSV, lerXLSX, detectarColunas, acharCabecalho, lerArquivo, separar, CAMPOS });
})();
