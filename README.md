<h1 align="center">Vitrine</h1>
<p align="center"><i>Painel de vendas para quem vende no Mercado Livre: envie o relatório e veja quanto a loja realmente deixou no bolso</i></p>

<p align="center">
  <img src="img/painel.png" alt="Painel da Vitrine com os números de 30 dias de uma loja de exemplo: faturamento, receita líquida, margem, pedidos, ticket médio, cancelamentos, gráfico de evolução e alertas" width="100%">
</p>

<p align="center">
  <a href="https://luccas03x.github.io/Vitrine/"><b>🔗 Abrir a Vitrine no navegador</b></a>
</p>

---

## 📌 Sobre o projeto

A **Vitrine** é um painel de vendas para pequenos vendedores de marketplace, pensado principalmente para o **Mercado Livre**. O Mercado Livre deixa baixar a lista de vendas em Excel, mas olhar aquela planilha não responde as perguntas que importam: quanto sobrou depois das tarifas e do frete? Quais produtos puxam a loja? Quais vendem bastante, mas quase não deixam dinheiro?

### De onde veio a ideia

Em 2024, eu tinha com a minha família um e-commerce, a **Lulumar E-commerce**. No dia a dia da loja, eu sentia falta de uma forma simples de entender as vendas: saber o que estava dando certo, quanto ia embora em tarifas e frete e onde dava para vender mais. Foi aí que tive a ideia de um painel que transformasse o relatório de vendas num resumo fácil de ler, com uma noção clara dos gastos.

Na época, eu não sabia muito bem como tirar essa ideia do papel. A Lulumar acabou não dando certo e decidimos encerrar a loja, mas a ideia ficou guardada. Em 2026, finalmente consegui organizá-la e colocar o projeto em prática.

Você envia o relatório (`.xlsx` ou `.csv`) e o painel mostra:

- **Números principais** do período: faturamento bruto, receita líquida (depois das tarifas e do frete), margem, pedidos, ticket médio e cancelamentos, com a comparação com o período anterior
- **Gráfico da evolução** do faturamento e da receita líquida, por dia, semana ou mês
- **Tabela de produtos** com unidades, bruto, custos, líquido e margem de cada um, com busca e ordenação
- **Receita média por dia da semana**
- **Alertas automáticos**, como produto que parou de vender, produto com margem baixa, dependência de poucos produtos e cancelamentos acima do normal
- **Chat com IA (opcional)** para tirar dúvidas sobre os números, como "qual produto eu deveria divulgar mais?"

Também dá para ver tudo funcionando com uma **loja de exemplo** (6 meses de vendas fictícias), sem precisar ter uma conta de vendedor.

> ℹ️ **Projeto pessoal:** ideia de 2024, colocada em prática em 2026. Tudo roda no navegador, sem servidor: a planilha não é enviada para lugar nenhum.

## 🧠 Como funciona

1. **Ler a planilha.** O arquivo é aberto no próprio navegador. O `.csv` tem o separador (`;`, `,` ou tab) detectado sozinho. O `.xlsx` é, na verdade, um `.zip` com arquivos XML dentro: o site abre esse zip e lê a primeira aba sem nenhuma biblioteca externa, usando a `DecompressionStream` que já vem nos navegadores.
2. **Reconhecer as colunas.** O relatório do Mercado Livre tem linhas de título antes do cabeçalho e dezenas de colunas. O site procura a linha que parece o cabeçalho e reconhece cada coluna pelo nome (`Data da venda`, `Receita por produtos (BRL)`, `Tarifa de venda e impostos (BRL)`...). Se faltar alguma obrigatória (data, produto ou valor), aparece uma tela para a pessoa escolher a coluna certa. Isso faz funcionar também com planilhas de outros lugares.
3. **Entender os valores.** Datas como `15 de novembro de 2026 14:32 hs.`, `15/11/2026` ou o número de série do Excel viram datas. Valores como `R$ 1.234,56` ou `-15,30` viram números. Tarifas e frete são tratados sempre como custo, já que cada relatório usa um sinal diferente. Pedidos cancelados ou devolvidos saem das contas e entram na taxa de cancelamento.
4. **Calcular.** Os pedidos são recortados no período escolhido (7, 30, 90 dias ou tudo), e o período anterior do mesmo tamanho é usado para a comparação. Daí saem os totais, a tabela por produto e as séries dos gráficos.
5. **Alertas.** Regras simples olham os números e escrevem frases curtas. Por exemplo: um produto com 3 ou mais vendas e margem abaixo de 75% da média da loja gera o alerta de margem baixa.
6. **IA.** Quando ligada, a IA recebe **só um resumo dos números já calculados** (totais, tabela de produtos e evolução), nunca a planilha nem pedido por pedido. Ela é instruída a responder só com base nesse resumo e a dizer quando um dado não está no relatório (custo do produto, estoque, visitas).

<p align="center">
  <img src="img/ia.png" alt="Chat da Vitrine respondendo qual produto divulgar mais, com base nos números da loja de exemplo" width="720">
  <br>
  <sub>O chat com IA respondendo sobre a loja de exemplo</sub>
</p>

### Por que o relatório, e não a conexão direta com a conta?

O Mercado Livre tem uma API oficial, mas para usar a conta de um vendedor é preciso um **login OAuth**, e esse login exige uma **chave secreta do aplicativo** guardada num servidor. O GitHub Pages só hospeda arquivos estáticos: qualquer chave colocada no site ficaria visível para todo mundo. Usar o relatório que o próprio vendedor baixa resolve isso e ainda tem duas vantagens: os dados nunca saem do computador da pessoa, e o site funciona com qualquer planilha de vendas.

## 🛠️ Tecnologias

- HTML5, CSS3 e JavaScript puro, sem frameworks e sem bibliotecas
- Gráficos em SVG feitos à mão
- Leitura de `.xlsx` com `DecompressionStream` e de `.csv` com um leitor próprio
- [Groq](https://console.groq.com/) com o modelo `openai/gpt-oss-20b` (IA opcional, com a chave de quem usa)
- Testes com o `node:test`, que já vem no Node.js
- GitHub Pages para publicar

## 📁 Estrutura

```
Vitrine/
├── docs/                   # o site (GitHub Pages)
│   ├── index.html
│   ├── style.css
│   ├── modelo-vendas.csv   # planilha modelo para baixar
│   └── js/
│       ├── leitor.js       # leitura de .csv e .xlsx, reconhecimento de colunas, datas e valores
│       ├── analise.js      # pedidos, totais, produtos, séries, alertas e resumo para a IA
│       ├── graficos.js     # gráfico de linhas e de barras em SVG
│       ├── ia.js           # conversa com a Groq
│       ├── exemplo.js      # gera a loja de exemplo
│       └── app.js          # telas e interação
├── tests/
│   ├── vitrine.test.js     # testes automatizados
│   └── planilha-teste.xlsx # mini relatório no formato do Mercado Livre
└── img/                    # imagens do README
```

## ▶️ Como executar

### No navegador

É só abrir o [link do site](https://luccas03x.github.io/Vitrine/) e clicar em **Ver com dados de exemplo** ou enviar um relatório.

Para usar a IA, crie uma chave gratuita em [console.groq.com/keys](https://console.groq.com/keys) e cole no campo "Pergunte sobre a sua loja". A chave fica salva só no seu navegador e pode ser removida a qualquer momento.

### No computador

Não precisa instalar nada: basta abrir o `docs/index.html` no navegador.

### Testes

Com o [Node.js](https://nodejs.org/) 18 ou superior instalado, na pasta do projeto:

```bash
node --test
```

Os testes conferem a leitura de valores e datas nos vários formatos, a leitura de `.csv` e de um `.xlsx` de verdade, o reconhecimento das colunas do relatório do Mercado Livre e da planilha modelo, os cálculos (totais, cancelamentos, produtos, períodos e séries), os alertas e o resumo enviado para a IA.

## 🔒 Privacidade

- A planilha é lida **no navegador** e não é enviada para nenhum servidor.
- Sem a IA ligada, o site não faz nenhuma chamada externa.
- Com a IA ligada, só o **resumo dos números** vai para a Groq, a cada pergunta.
- A chave da Groq fica no `localStorage` do navegador de quem usa. Ela **nunca** deve ser colocada no código.

## 🚧 Limitações e próximos passos

- **"Receita líquida" não é lucro.** Ela desconta as tarifas e o frete, mas não o custo do produto nem os impostos da loja. Um próximo passo seria deixar a pessoa informar o custo de cada produto para calcular o lucro de verdade.
- **Os nomes das colunas podem mudar.** Se o Mercado Livre mudar o relatório, o reconhecimento automático pode falhar. Nesse caso, a tela de colunas deixa escolher manualmente.
- **Vendas em carrinho** (vários produtos no mesmo pedido) aparecem no relatório de formas diferentes dependendo da versão. O site conta cada linha como um item e usa o número da venda para contar os pedidos.
- **Arquivos `.xls`** (Excel antigo) não são lidos. É preciso salvar como `.xlsx` ou `.csv`.
- Uma versão com **conexão direta à conta** precisaria de um pequeno servidor (por exemplo, em Python) para fazer o login OAuth com segurança.

## 🤖 Uso de IA no desenvolvimento

Eu tinha essa ideia desde 2024, mas não sabia como organizá-la: o que o painel deveria mostrar, por onde começar e como transformar tudo isso num projeto. O Claude me ajudou a organizar essas ideias e a transformá-las em código. Ele também me ajudou a:

- trocar a conexão com a API do Mercado Livre pelo relatório de vendas;
- escrever a leitura de `.xlsx` e `.csv` e o reconhecimento das colunas;
- escrever os cálculos, os alertas, os gráficos em SVG e a integração com a IA da Groq.

O Claude foi só uma ferramenta de desenvolvimento e não faz parte do site. A IA que a Vitrine usa no chat é o modelo `gpt-oss-20b`, da OpenAI, pela API da Groq.

## 📄 Aviso

Projeto independente, sem relação com o Mercado Livre. "Mercado Livre" é marca de seus respectivos donos e aparece aqui só para indicar com qual relatório o site funciona. A loja de exemplo e todos os números das imagens são fictícios.
