#!/usr/bin/env node
/* next.js — o CLI dos autores: roda a árvore de arquivos de cada caixa no motor do Next e mostra
 * a tabela de rotas + o HTML, ou o resultado da meta.
 *
 *   node tools/next.js pagina.html                      # todas as caixas pre.sql da página
 *   node tools/next.js pagina.html --meta "valor:select count(*) from produtos=4"
 *   node tools/next.js --sql "select * from produtos" --rota /
 *   node tools/next.js --sql "select * from nada" --meta "erro:does not exist"
 *   --json
 *
 * Sai com 1 quando a meta não é cumprida.
 */
"use strict";

const fs = require("fs");
const path = require("path");
const { abrir } = require("./compilar");
const N = require("./nucleo");

const args = process.argv.slice(2);
const valor = (nome, padrao) => {
  const i = args.indexOf(nome);
  return i === -1 ? padrao : args[i + 1];
};
const opcoes = {
  meta: valor("--meta", ""),
  sql: valor("--codigo", null),
  seed: valor("--rota", "/"),
  json: args.includes("--json")
};
const arquivos = args.filter((a) => !a.startsWith("--") && !["--meta", "--codigo", "--rota"].includes(args[args.indexOf(a) - 1]));

function lerTrechos(arquivo) {
  const html = fs.readFileSync(arquivo, "utf8");
  const src = N.prepararHtml(html);
  const tags = N.varrer(src);
  const caixas = N.listar(tags, "div", (at) => N.temClasse(at, "trynext"));
  const caixaDe = (el) => caixas.find((c) => N.dentroDe(c, el.ini)) || null;
  return N.listar(tags, "pre", (at) => N.temClasse(at, "jsx")).map((b, i) => {
    const cx = caixaDe(b);
    const at = (cx && cx.at) || {};
    return {
      nome: path.basename(arquivo) + " #" + (i + 1),
      codigo: N.decodificarEntidades(src.slice(b.fimTag, b.fimEl ?? src.length)).replace(/^\n/, "").replace(/\s+$/, ""),
      rota: b.at["data-rota"] || at["data-rota"] || opcoes.rota,
      meta: at["data-goal"] || ""
    };
  });
}

(async () => {
  const trechos = opcoes.codigo
    ? [{ nome: "trecho", codigo: opcoes.codigo, rota: opcoes.rota, meta: "" }]
    : arquivos.flatMap(lerTrechos);
  if (!trechos.length) {
    console.error('uso: node tools/next.js pagina.html [--meta "valor:select count(*) from produtos=4"]');
    console.error('      node tools/next.js --sql "select * from produtos" [--rota /]');
    process.exit(2);
  }
  const nav = await abrir();
  let falhas = 0;
  for (const t of trechos) {
    const meta = opcoes.meta || t.meta;
    const extras = { rota: t.rota };
    if (meta) {
      const r = await nav.avaliar(t.codigo, meta, 0, "jsx", extras);
      if (opcoes.json) console.log(JSON.stringify({ trecho: t.nome, ...r }, null, 1));
      else {
        console.log("== " + t.nome + ": " + (r.ok ? "meta cumprida" : "meta NÃO cumprida — " + r.motivo));
        console.log(r.saida);
      }
      if (!r.ok) falhas++;
      continue;
    }
    const r = await nav.rodar(t.codigo, "jsx", extras);
    console.log("== " + t.nome);
    console.log(r || "(nada)");
  }
  await nav.fechar();
  process.exit(falhas ? 1 : 0);
})();
