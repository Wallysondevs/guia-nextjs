# CONTRIBUINDO — o contrato do Guia Next.js

Você vai escrever **uma aula** (ou algumas) deste guia. O testador cobra o contrato abaixo; nada aqui é
sugestão. Antes de escrever, **leia `primeira-pagina.html` inteiro** — é a página modelo aprovada.

## 1. O que é uma aula

- Público: quem **nunca programou**. Tom de escola (W3Schools), em **pt-BR**.
- O cenário é sempre a **padaria da Ana** (`ana@notebook`, `/home/ana`, `loja.test`, `192.0.2.10`).
- **2.800 a 4.000 palavras visíveis** por página. Abaixo de 2.500 o testador reprova.
- Cada página é uma lição completa: problema → anatomia → exemplos → erros comuns → exercício → resumo.

## 2. Estrutura obrigatória (o testador confere item por item)

```html
<!doctype html><html lang="pt-BR"><head>
  <meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">
  <title>Título da Aula | Guia Next.js</title>   <!-- TEM DE terminar em "| Guia Next.js" -->
  <meta name="description" content="uma frase">
  <link rel="icon" href="data:,"><link rel="stylesheet" href="assets/style.css">
  <script>(function(){try{var t=localStorage.getItem("tema");if(t)document.documentElement.setAttribute("data-theme",t);}catch(e){}})();</script>
</head><body><div class="layout">
<nav class="sidebar" id="sidebar" aria-label="Tópicos"></nav>
<main class="main"><div class="content">
<div class="pager"></div>          <!-- o PRIMEIRO de dois -->
  <h1>Título <span class="hl">com uma palavra destacada</span></h1>
  <p class="intro">parágrafo de abertura</p>
  <div class="note"><strong>Você vai aprender</strong><ul><li>…</li></ul></div>
  <h2>1. …</h2> … <h2>10. …</h2>
  <h2>Resumo</h2>
<div class="pager"></div>          <!-- o SEGUNDO -->
</div></main></div>
<script src="assets/site.js"></script></body></html>
```

Contagem para **aula**: 10 `<h2>` de conteúdo **+** `<h2>Resumo</h2>`; 1 `dl.anatomy`; 2 `pre.term`;
3 `div.cenario`; 2 `table.ref` (cada um dentro de `.table-wrap`); 3 `div.mc`; 1 `div.exercise`;
3 caixas `.trynext` (o mínimo; 4 é aceito); 1 `div.note` com “Você vai aprender”.

Estruturas prontas — copie de `primeira-pagina.html`:
`dl.anatomy` (`<dt>`/`<dd>`), `pre.term` (saída de terminal, **sem** escapar), `div.cenario`
(`p.cen-titulo` + `p`), `table.ref` (dentro de `div.table-wrap`), `div.mc` (`data-answer="2"` e
`p.mc-q` + 3 `label` com `input type=radio`), `div.exercise` (`p.ex-titulo`, `div.ex-code` com
`<input data-answer="…">`, `p.ex-dica`).

## 3. A caixa `.trynext` — o coração da página

```html
<div class="trynext" data-goal="texto:Bem-vindo à padaria" data-rota="/">
  <p class="try-task">O que o aluno deve fazer, em uma ou duas frases.</p>
<pre class="jsx">// app/layout.jsx
export default function RootLayout({ children }) {
  return (&lt;html lang="pt-BR"&gt;&lt;body&gt;{children}&lt;/body&gt;&lt;/html&gt;);
}

// app/page.jsx
export default function Home() {
  return &lt;h1&gt;Bem-vindo à padaria&lt;/h1&gt;;
}</pre>
<pre class="out">
(saída — o `--fix` grava isso para você; deixe como está)
</pre>
<pre class="solucao">…mesma árvore, agora cumprindo a meta…</pre>
</div>
```

Regras que o testador cobra:

1. O `pre.jsx` é uma **árvore de arquivos**: cada arquivo começa com o caminho na primeira linha, em
   comentário (`// app/page.jsx`). Só caminhos dentro de `app/`.
2. **O código inicial tem de FALHAR a meta e a `pre.solucao` tem de CUMPRIR.** Missão que o inicial já
   cumpre é reprovada (“a missão não pede nada”).
3. `data-goal` usa passos separados por `;;`, só estes quatro:
   - `texto:<trecho da saída>` — a saída inclui a tabela de rotas e o HTML
   - `html:<trecho do HTML gerado>` — ex.: `html:<li>Café</li>`
   - `rota:</caminho>` — rota que tem de aparecer na tabela (padrão, ex.: `rota:/produtos/[id]`)
   - `erro:<trecho da mensagem>` — mensagem de erro do Next
4. `data-rota` é a URL que a caixa abre (padrão `/`). Use rota concreta para testar `[id]`
   (`data-rota="/produtos/7"`).
5. `export default` é obrigatório em `page.jsx` e `layout.jsx`; o layout raiz precisa de
   `<html>` e `<body>`.
6. Tudo dentro de `<pre>` (menos `pre.term` e `pre.out`) tem de estar escapado: `&lt;` `&gt;` `&amp;`.

## 4. O ciclo, por página (rode sempre os três)

```bash
cd ~/guia-nextjs-novo
export NODE_OPTIONS=--max-old-space-size=900

node tools/testar-missoes.js pagina.html      # contrato + metas → tem de dar 0 FALHA
node tools/verificar-saidas.js --fix pagina.html   # grava a saída real nos pre.out
node tools/verificar-saidas.js -q pagina.html      # confere que ficou estável
node tools/testar-navegador.js pagina.html         # cliques, 375 px, console
```

Para ver o que o motor responde sem abrir navegador:

```bash
node tools/next.js pagina.html                 # tabela de rotas + HTML de cada caixa
node tools/next.js --codigo tmp/arvore.txt --rota /produtos/7 --meta "texto:Produto 7"
```

## 5. Proibido

- Mexer em `assets/`, `tools/`, `index.html`, `primeira-pagina.html` ou na página de outro autor.
- Usar `git` (quem commita é quem coordena).
- Inventar nome de máquina, IP, usuário ou caminho fora dos do cenário (`ana@notebook`, `/home/ana`).
- Deixar processo rodando: `testar-navegador` abre um Chromium e o fecha sozinho; não deixe nada em
  segundo plano.
- Placeholder de rascunho (`TODO`, `lorem`, `…a preencher`): o testador reprova.
