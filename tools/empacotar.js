#!/usr/bin/env node
/* empacotar.js — monta o pacote do motor que o navegador carrega.

   Gera:
     assets/vendor/nextbox.bundle.js   React 19 + react-dom/server.browser + esbuild-wasm (browser)
     assets/vendor/esbuild.wasm        o compilador de verdade (~14 MB)

   O bundle expõe window.__NEXTBOX_VENDOR = { esbuild, React, ReactDOMServer } e é o que
   assets/nextbox.js usa quando roda no navegador. Sem ele a caixa não monta.

   Uso:
     node tools/empacotar.js            # gera
     node tools/empacotar.js --checar   # confere versões e tamanhos (usado antes de publicar)
*/
"use strict";

const fs = require("fs");
const os = require("os");
const path = require("path");

const RAIZ = path.join(__dirname, "..");
const LAB = process.env.LAB_NEXT || path.join(os.homedir(), "lab-next");
const VENDOR = path.join(RAIZ, "assets/vendor");

function versao(pacote) {
  try { return JSON.parse(fs.readFileSync(path.join(LAB, "node_modules", pacote, "package.json"), "utf8")).version; }
  catch (e) { return null; }
}

function checar() {
  const alvos = ["next", "react", "react-dom", "esbuild-wasm", "esbuild"];
  const versoes = {};
  alvos.forEach((a) => { versoes[a] = versao(a); });
  const faltando = alvos.filter((a) => !versoes[a]);
  const bundle = path.join(VENDOR, "nextbox.bundle.js");
  const wasm = path.join(VENDOR, "esbuild.wasm");
  const tamanhos = {
    bundle: fs.existsSync(bundle) ? (fs.statSync(bundle).size / 1024).toFixed(0) + " KB" : "ausente",
    wasm: fs.existsSync(wasm) ? (fs.statSync(wasm).size / 1048576).toFixed(1) + " MB" : "ausente"
  };
  console.log("laboratório:", LAB);
  alvos.forEach((a) => console.log("  " + a + ": " + (versoes[a] || "AUSENTE")));
  console.log("vendor: bundle " + tamanhos.bundle + " · wasm " + tamanhos.wasm);
  if (faltando.length) { console.error("faltam no laboratório: " + faltando.join(", ")); process.exit(1); }
  if (tamanhos.bundle === "ausente" || tamanhos.wasm === "ausente") {
    console.error("rode: node tools/empacotar.js");
    process.exit(1);
  }
  return versoes;
}

function gerar() {
  const esbuild = require(path.join(LAB, "node_modules/esbuild"));
  fs.mkdirSync(VENDOR, { recursive: true });

  const entrada = path.join(VENDOR, "entrada.js");
  fs.writeFileSync(entrada, [
    'import * as esbuild from "esbuild-wasm";',
    'import * as React from "react";',
    'import * as ReactDOMServer from "react-dom/server.browser";',
    'import * as jsxRuntime from "react/jsx-runtime";',
    'globalThis.__NEXTBOX_VENDOR = { esbuild: esbuild, React: React, ReactDOMServer: ReactDOMServer, jsxRuntime: jsxRuntime };',
    ''
  ].join("\n"));

  const r = esbuild.buildSync({
    entryPoints: [entrada],
    bundle: true,
    format: "iife",
    platform: "browser",
    target: ["es2020"],
    minify: true,
    write: false,
    absWorkingDir: LAB,
    nodePaths: [path.join(LAB, "node_modules")],
    define: { "process.env.NODE_ENV": '"production"', global: "globalThis" },
    logLevel: "warning"
  });

  const bundle = path.join(VENDOR, "nextbox.bundle.js");
  fs.writeFileSync(bundle, r.outputFiles[0].contents);
  fs.rmSync(entrada, { force: true });

  const wasmOrigem = path.join(LAB, "node_modules/esbuild-wasm/esbuild.wasm");
  fs.copyFileSync(wasmOrigem, path.join(VENDOR, "esbuild.wasm"));

  console.log("bundle: " + (fs.statSync(bundle).size / 1024).toFixed(0) + " KB");
  console.log("wasm:   " + (fs.statSync(path.join(VENDOR, "esbuild.wasm")).size / 1048576).toFixed(1) + " MB");
}

if (require.main === module) {
  if (process.argv.includes("--checar")) checar();
  else { gerar(); checar(); }
}

module.exports = { checar, gerar };
