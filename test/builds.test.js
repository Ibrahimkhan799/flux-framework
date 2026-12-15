// Checks the built files in dist/ (run `npm run build` first; `npm test` does).
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { createRequire } from "node:module";
import { JSDOM } from "jsdom";

const dist = new URL("../dist/", import.meta.url);
const read = (f) => readFileSync(new URL(f, dist), "utf8");
const API = ["html", "raw", "on", "mount", "useState", "useEffect", "each", "createRouter", "createPortal"];

test("dist/flux.js exposes window.Flux for <script> tags", () => {
  const dom = new JSDOM(
    `<body><div id="app" class="c"></div><script>${read("flux.js")}</script>
     <script>
       const { html, on, mount, useState } = window.Flux;
       mount(() => { const [n, s] = useState(0);
         return html\`<button \${on("click", () => s(n + 1))}>\${n}</button>\`; }, "#app");
     </script></body>`,
    { runScripts: "dangerously" },
  );
  const { Flux, document } = dom.window;
  assert.equal(typeof Flux, "object");
  for (const name of API) assert.equal(typeof Flux[name], "function", name);
  const btn = document.querySelector("#app button");
  btn.click();
  assert.equal(btn.textContent, "1");
  assert.equal(document.getElementById("app").className, "c");
});

test("dist/flux.cjs can be required in Node without a DOM", () => {
  const Flux = createRequire(import.meta.url)("../dist/flux.cjs");
  for (const name of API) assert.equal(typeof Flux[name], "function", name);
  assert.equal(String(Flux.html`<p>${"<x>"}</p>`), "<p>&lt;x&gt;</p>");
  assert.throws(() => Flux.createRouter([]), /browser environment/);
});

test("dist/flux.esm.js can be imported in Node without a DOM", async () => {
  const Flux = await import("../dist/flux.esm.js");
  for (const name of API) assert.equal(typeof Flux[name], "function", name);
  assert.equal(String(Flux.html`<p title="${'"'}"></p>`), '<p title="&quot;"></p>');
});

test("package entry points resolve", async () => {
  const pkg = JSON.parse(readFileSync(new URL("../package.json", import.meta.url)));
  const viaImport = await import(pkg.name);
  const viaRequire = createRequire(import.meta.url)(pkg.name);
  assert.equal(typeof viaImport.mount, "function");
  assert.equal(typeof viaRequire.mount, "function");
});
