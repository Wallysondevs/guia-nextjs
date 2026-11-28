/* =====================================================================
   nextbox.js — o motor das caixas do Guia Next.js.

   O que ele faz, de verdade:
   - lê uma árvore de arquivos (app/layout.jsx, app/page.jsx, app/produtos/[id]/page.jsx…)
   - resolve as rotas pelas convenções do App Router (page, layout, [param], [...slug], (grupo))
   - compila cada arquivo com o esbuild (JSX → JS, o mesmo compilador nos dois lados)
   - executa os componentes com o React 19 (renderToStaticMarkup), resolvendo componentes
     async como o servidor do Next faz
   - devolve a tabela de rotas no formato do `next build` e o HTML renderizado

   O que ele NÃO faz: substituir o build do Next. Todo texto que ele imprime é conferido
   contra um `next build` real (16.x) por tools/oraculo.js e tools/verificar-saidas.js.
   ===================================================================== */
(function (raiz) {
  "use strict";

  var ehNode = typeof window === "undefined";
  var cacheCompilado = {};
  var esbuild = null;
  var React = null;
  var ReactDOMServer = null;

  /* ---------- carregamento dos motores (Node x navegador) ---------- */
  var baseDoNode = null;
  function baseModulos() {
    if (!baseDoNode) carregarNoNode();
    return baseDoNode;
  }

  function carregarNoNode() {
    var caminhos = [
      process.env.NEXTBOX_MODULES || "",
      require("path").join(process.env.HOME || "/home/wallyson", "lab-next/node_modules"),
      require("path").join(__dirname, "..", "node_modules")
    ].filter(Boolean);
    var erro = null;
    for (var i = 0; i < caminhos.length; i++) {
      try {
        var e = require(require("path").join(caminhos[i], "esbuild-wasm"));
        var r = require(require("path").join(caminhos[i], "react"));
        var s = require(require("path").join(caminhos[i], "react-dom/server"));
        baseDoNode = caminhos[i];
        return { esbuild: e, React: r, ReactDOMServer: s };
      } catch (x) { erro = x; }
    }
    throw new Error("não achei esbuild-wasm/react/react-dom (tentei " + caminhos.join(", ") + "): " + (erro && erro.message));
  }

  async function pronto() {
    if (React) return;
    if (ehNode) {
      var m = carregarNoNode();
      esbuild = m.esbuild; React = m.React; ReactDOMServer = m.ReactDOMServer;
      await esbuild.initialize({});
      return;
    }
    /* navegador: tools/empacotar.js gera assets/vendor/nextbox.bundle.js, que expõe
       window.__NEXTBOX_VENDOR = { esbuild, React, ReactDOMServer } */
    var v = raiz.__NEXTBOX_VENDOR;
    if (!v) throw new Error("bundle do motor não carregado (assets/vendor/nextbox.bundle.js)");
    esbuild = v.esbuild; React = v.React; ReactDOMServer = v.ReactDOMServer;
    await esbuild.initialize({ wasmURL: raiz.__NEXTBOX_WASM || "assets/vendor/esbuild.wasm" });
  }

  /* ---------- 1. ler a árvore de arquivos do código da caixa ---------- */
  /* Cada arquivo começa com um comentário de caminho:
       // app/page.jsx
     Seguido do conteúdo até o próximo marcador. */
  var MARCA = /^\s*(?:\/\/|\/\*)\s*(app\/[A-Za-z0-9_\-\[\]\.\/\(\)]*\.(?:jsx|js|tsx|ts|css))\s*(?:\*\/)?\s*$/;
  var MARCA_ALT = /^\s*#\s*(app\/[A-Za-z0-9_\-\[\]\.\/\(\)]*\.(?:jsx|js|tsx|ts|css))\s*$/;

  function lerArvore(codigo) {
    var linhas = String(codigo).replace(/\r\n/g, "\n").split("\n");
    var arquivos = {};
    var atual = null;
    var buffer = [];
    var fechar = function () {
      if (atual) arquivos[atual] = buffer.join("\n").replace(/^\n+/, "").replace(/\s+$/, "");
    };
    for (var i = 0; i < linhas.length; i++) {
      var m = linhas[i].match(MARCA) || linhas[i].match(MARCA_ALT);
      if (m) { fechar(); atual = m[1]; buffer = []; continue; }
      if (atual) buffer.push(linhas[i]);
    }
    fechar();
    if (!Object.keys(arquivos).length) {
      throw new ErroDeUso("a caixa precisa de pelo menos um arquivo com o caminho na primeira linha, assim:\n  // app/page.jsx");
    }
    return arquivos;
  }

  function ErroDeUso(msg) { this.name = "ErroDeUso"; this.message = msg; }
  ErroDeUso.prototype = Object.create(Error.prototype);

  /* ---------- 2. resolver as rotas pelas convenções do App Router ---------- */
  var ESPECIAIS = ["page", "layout", "template", "loading", "error", "not-found", "global-error", "route"];

  function ehGrupo(seg) { return seg.charAt(0) === "(" && seg.charAt(seg.length - 1) === ")"; }
  function ehParalela(seg) { return seg.charAt(0) === "@"; }

  function analisarRotas(arquivos) {
    var rotas = [];
    Object.keys(arquivos).sort().forEach(function (caminho) {
      var partes = caminho.replace(/^app\//, "").split("/");
      var arquivo = partes.pop();
      var nome = arquivo.replace(/\.(jsx|js|tsx|ts)$/, "");
      if (ESPECIAIS.indexOf(nome) === -1) return;
      var url = "/" + partes.filter(function (s) { return s && !ehGrupo(s) && !ehParalela(s); }).join("/");
      url = url.replace(/\/+$/, "") || "/";
      rotas.push({
        caminho: caminho, tipo: nome, url: url,
        segmentos: partes,
        dinamica: /\[.*\]/.test(url),
        catchAll: /\[\.\.\./.test(url)
      });
    });
    return rotas;
  }

  function tabelaDeRotas(rotas) {
    var urls = {};
    rotas.filter(function (r) { return r.tipo === "page" || r.tipo === "route"; }).forEach(function (r) { urls[r.url] = r; });
    var lista = Object.keys(urls).sort();
    var comNot = lista.concat(["/_not-found"]).sort();
    var largura = Math.max.apply(null, comNot.map(function (u) { return u.length; })) + 2;
    var linhas = ["Route (app)"];
    comNot.forEach(function (u, i) {
      var r = urls[u];
      var simbolo = r && r.dinamica ? "ƒ" : "○";
      var marca = i === 0 ? "┌" : (i === comNot.length - 1 ? "└" : "├");
      linhas.push(marca + " " + simbolo + " " + u.padEnd(largura));
    });
    linhas.push("");
    linhas.push("○  (Static)  prerendered as static content");
    linhas.push("ƒ  (Dynamic)  server-rendered on demand");
    return linhas.join("\n");
  }

  /* ---------- 3. validações que reproduzem os erros do Next ---------- */
  function validar(arquivos, rotas) {
    var temLayoutRaiz = arquivos["app/layout.jsx"] || arquivos["app/layout.js"] || arquivos["app/layout.tsx"];
    var temPagina = rotas.some(function (r) { return r.tipo === "page" && r.url === "/"; });
    if (temPagina && !temLayoutRaiz) {
      return "page.jsx doesn't have a root layout. To fix this error, make sure every page has a root layout.";
    }
    if (temLayoutRaiz && !/<html[\s>]/.test(temLayoutRaiz) && !/React\.createElement\(\s*["']html["']/.test(temLayoutRaiz)) {
      return "The root layout must contain <html> and <body> tags.";
    }
    var semExport = Object.keys(arquivos).filter(function (c) {
      return /^app\//.test(c) && /\.(jsx|tsx)$/.test(c) &&
        ESPECIAIS.indexOf(c.split("/").pop().replace(/\.(jsx|tsx)$/, "")) !== -1 &&
        !/export\s+default/.test(arquivos[c]);
    });
    if (semExport.length) {
      var alvo = semExport[0];
      var nome2 = alvo.split("/").pop().replace(/\.(jsx|tsx)$/, "");
      return "The " + nome2 + " file must export a default React component: " + alvo + " não tem export default.";
    }
    return null;
  }

  /* ---------- 4. compilar com o esbuild (JSX → JS) ---------- */
  async function compilar(caminho, fonte) {
    var chave = caminho + "\u0000" + fonte;
    if (cacheCompilado[chave]) return cacheCompilado[chave];
    var r = await esbuild.transform(fonte, {
      loader: "jsx", jsx: "automatic", format: "cjs", target: "es2020", sourcefile: caminho
    });
    cacheCompilado[chave] = r.code;
    return r.code;
  }

  /* transforma o CommonJS gerado em um objeto de exports executável */
  function executar(codigo, caminho, escopo) {
    var module = { exports: {} };
    var exigir = function (mod) {
      if (escopo && escopo[mod]) return escopo[mod];
      if (ehNode) return require(require("path").join(baseModulos(), mod));
      throw new Error("import não disponível na caixa: " + mod);
    };
    var fn = new Function("module", "exports", "require", "React", codigo);
    fn(module, module.exports, exigir, React);
    return module.exports;
  }

  /* ---------- 5. renderizar resolvendo componentes async (como o servidor) ---------- */
  async function resolverArvore(no, props) {
    if (no == null || typeof no === "boolean") return no;
    if (typeof no === "string" || typeof no === "number") return no;
    if (Array.isArray(no)) {
      var saida = [];
      for (var i = 0; i < no.length; i++) saida.push(await resolverArvore(no[i]));
      return saida;
    }
    if (!React.isValidElement(no)) return no;
    var tipo = no.type;
    if (typeof tipo === "function") {
      var res = tipo(no.props);
      if (res && typeof res.then === "function") res = await res;
      return resolverArvore(res);
    }
    var filhos = no.props && no.props.children;
    if (filhos === undefined) return no;
    var novos = await resolverArvore(filhos);
    var props = Object.assign({}, no.props);
    delete props.children;
    if (!Array.isArray(novos)) novos = [novos];
    return React.cloneElement.apply(React, [no, props].concat(novos));
  }

  /* ---------- 6. montar layout + page de uma rota ---------- */
  function rotasPara(url) {
    return null;
  }

  function montar(url, arquivos, rotas) {
    var alvo = rotas.filter(function (r) { return r.url === url && r.tipo === "page"; })[0];
    if (!alvo) return null;
    var cadeia = [];
    for (var i = alvo.segmentos.length; i >= 0; i--) {
      var segs = alvo.segmentos.slice(0, i);
      var prefixo = "app/" + segs.join("/");
      if (segs.length === 0) prefixo = "app";
      var lay = arquivos[prefixo + "/layout.jsx"] ? prefixo + "/layout.jsx"
        : arquivos[prefixo + "/layout.js"] ? prefixo + "/layout.js" : null;
      if (lay) cadeia.unshift(lay);
    }
    if (!cadeia.length) cadeia.unshift("app/layout.jsx");
    return { arquivo: alvo.caminho, cadeia: cadeia, params: extrairParams(alvo.url, url) };
  }

  function extrairParams(padrao, url) {
    var p = padrao.split("/").filter(Boolean);
    var u = url.split("/").filter(Boolean);
    var params = {};
    for (var i = 0; i < p.length; i++) {
      var seg = p[i];
      if (/^\[\.\.\..+\]$/.test(seg)) params[seg.slice(4, -1)] = u.slice(i);
      else if (/^\[.+\]$/.test(seg)) params[seg.slice(1, -1)] = u[i];
    }
    return params;
  }

  /* ---------- API pública ---------- */
  async function rodar(codigo, extras) {
    extras = extras || {};
    await pronto();
    var arquivos, rotas;
    try {
      arquivos = lerArvore(codigo);
      rotas = analisarRotas(arquivos);
      var erroConvencao = validar(arquivos, rotas);
      if (erroConvencao) return { ok: false, motivo: erroConvencao, saida: "⨯ " + erroConvencao, falhou: true };
    } catch (e) {
      return { ok: false, motivo: e.message, saida: "⨯ " + e.message, falhou: true };
    }

    var url = extras.rota || "/";
    var alvo = rotas.filter(function (r) { return r.url === url; })[0] || rotas.filter(function (r) { return r.tipo === "page"; })[0];
    if (!alvo) return { ok: false, motivo: "nenhuma página para renderizar", saida: "⨯ nenhuma página (falta app/page.jsx)", falhou: true };
    if (alvo.url !== url && !extras.rota) url = alvo.url;

    var escopo = { react: React };
    var modulos = {};
    var ordem = [];
    var montagem = montar(alvo.url, arquivos, rotas);
    (montagem ? montagem.cadeia : []).forEach(function (c) { ordem.push(c); });
    if (montagem) ordem.push(montagem.arquivo);

    try {
      for (var i = 0; i < ordem.length; i++) {
        var caminho = ordem[i];
        var codigoCompilado = await compilar(caminho, arquivos[caminho]);
        modulos[caminho] = executar(codigoCompilado, caminho, escopo);
      }
    } catch (e) {
      var msg = String(e.message || e).split("\n")[0];
      return { ok: false, motivo: msg, saida: "⨯ " + msg, falhou: true };
    }

    var params = montagem ? montagem.params : {};
    var arvore = null;
    for (var j = ordem.length - 1; j >= 0; j--) {
      var c2 = ordem[j];
      var mod = modulos[c2];
      var Comp = mod && (mod.default || mod.Page || mod.Layout);
      if (!Comp) continue;
      var props = { params: Promise.resolve(params) };
      if (arvore) props.children = arvore;
      var el = React.createElement(Comp, props);
      arvore = await resolverArvore(el);
    }

    var html = ReactDOMServer.renderToStaticMarkup(arvore);
    var tabela = tabelaDeRotas(rotas);
    var saida = tabela + "\n\n── HTML de " + url + " ──\n" + html;

    var r = { ok: true, motivo: "", saida: saida, html: html, rotas: rotas.map(function (x) { return x.url; }) };
    if (extras.meta) {
      var meta = avaliarMeta(extras.meta, saida);
      r.ok = meta.ok; r.motivo = meta.motivo;
      if (!meta.ok) r.saida = "⨯ meta não cumprida: " + meta.motivo + "\n" + saida;
    }
    return r;
  }

  /* metas no formato usado pelo guia: "texto:<trecho>", "rota:<url>", "nao:<trecho>" */
  function avaliarMeta(meta, saida) {
    var partes = String(meta).split(";;").map(function (s) { return s.trim(); }).filter(Boolean);
    for (var i = 0; i < partes.length; i++) {
      var p = partes[i];
      var sep = p.indexOf(":");
      var tipo = sep === -1 ? "texto" : p.slice(0, sep);
      var alvo = sep === -1 ? p : p.slice(sep + 1);
      if (tipo === "texto" && saida.indexOf(alvo) === -1) return { ok: false, motivo: "não apareceu «" + alvo + "»" };
      if (tipo === "nao" && saida.indexOf(alvo) !== -1) return { ok: false, motivo: "não devia aparecer «" + alvo + "»" };
      if (tipo === "rota" && saida.indexOf(alvo) === -1) return { ok: false, motivo: "rota " + alvo + " não listada" };
    }
    return { ok: true, motivo: "" };
  }

  async function fecharBanco() { /* não há processo para fechar: o esbuild roda em memória */ }

  var api = { rodar: rodar, avaliarMeta: avaliarMeta, fecharBanco: fecharBanco, lerArvore: lerArvore, analisarRotas: analisarRotas, tabelaDeRotas: tabelaDeRotas, pronto: pronto };
  raiz.nextbox = api;
  if (typeof module !== "undefined" && module.exports) module.exports = api;
})(typeof globalThis !== "undefined" ? globalThis : this);
