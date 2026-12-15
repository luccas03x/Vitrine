/*
 * Conversa com a IA (Groq), usando a chave da própria pessoa.
 *
 * A IA recebe só o resumo dos números (ver contextoParaIA em analise.js),
 * nunca a planilha. E ela é instruída a responder apenas com base nesse
 * resumo, para não inventar dados que a loja não tem.
 */
(function () {
  "use strict";
  const V = (globalThis.Vitrine = globalThis.Vitrine || {});

  const URL_GROQ = "https://api.groq.com/openai/v1/chat/completions";
  const MODELO = "openai/gpt-oss-20b";

  const INSTRUCOES = `Você é um consultor de vendas que ajuda pequenos vendedores de marketplace (como o Mercado Livre).
Você recebe um resumo com os números da loja, já calculados. Regras:
- Responda em português do Brasil, de forma curta e direta (no máximo 8 linhas ou uma lista curta).
- Use somente os números do resumo. Se a pergunta precisar de um dado que não está nele (estoque, visitas, custo do produto, concorrentes), diga que esse dado não está no relatório.
- Não invente valores. Quando fizer uma conta, mostre de onde ela veio.
- Sempre que fizer sentido, termine com uma sugestão prática.
- Não use tabelas nem títulos; use frases curtas ou listas com "-".
- "Receita líquida" é o valor vendido menos as tarifas e o frete. Ela não desconta o custo do produto nem impostos da loja, então não chame de lucro; se a pergunta for sobre lucro, explique isso.`;

  class ErroIA extends Error {}

  /**
   * historico: [{ role: "user" | "assistant", content }]
   * Retorna o texto da resposta.
   */
  async function perguntar(chave, contexto, historico, pergunta) {
    let resp;
    try {
      resp = await fetch(URL_GROQ, {
        method: "POST",
        headers: { "Content-Type": "application/json", Authorization: "Bearer " + chave },
        body: JSON.stringify({
          model: MODELO,
          temperature: 0.4,
          messages: [
            { role: "system", content: INSTRUCOES },
            { role: "system", content: "Resumo atual da loja:\n\n" + contexto },
            ...historico.slice(-8), // só as últimas mensagens, para não crescer sem limite
            { role: "user", content: pergunta },
          ],
        }),
      });
    } catch (e) {
      throw new ErroIA("Não consegui falar com a Groq. Confira a sua conexão.");
    }
    if (resp.status === 401) throw new ErroIA("A chave da Groq é inválida. Confira se você copiou ela inteira.");
    if (resp.status === 429) throw new ErroIA("Limite de uso da Groq atingido. Espere um minuto e tente de novo.");
    if (!resp.ok) throw new ErroIA("A Groq respondeu com erro (" + resp.status + "). Tente de novo daqui a pouco.");
    const dados = await resp.json();
    const texto = dados.choices?.[0]?.message?.content?.trim();
    if (!texto) throw new ErroIA("A IA não devolveu resposta. Tente perguntar de outro jeito.");
    return texto;
  }

  /**
   * Transforma o pouco de Markdown que a IA costuma usar (negrito e listas)
   * em HTML. O texto é escapado antes, então a resposta nunca vira código.
   */
  function formatarResposta(texto) {
    const escapar = (t) => t.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
    const inline = (t) => escapar(t).replace(/\*\*(.+?)\*\*/g, "<strong>$1</strong>").replace(/`([^`]+)`/g, "<code>$1</code>");
    const blocos = [];
    let lista = null;
    for (const linha of texto.split("\n")) {
      const item = linha.match(/^\s*(?:[-*•]|\d+[.)])\s+(.*)/);
      if (item) {
        if (!lista) { lista = []; blocos.push(lista); }
        lista.push(inline(item[1]));
      } else {
        lista = null;
        if (linha.trim()) blocos.push(inline(linha.replace(/^#+\s*/, "")));
      }
    }
    return blocos.map((b) => (Array.isArray(b) ? "<ul>" + b.map((i) => `<li>${i}</li>`).join("") + "</ul>" : `<p>${b}</p>`)).join("");
  }

  V.ia = { perguntar, formatarResposta, MODELO, ErroIA };
})();
