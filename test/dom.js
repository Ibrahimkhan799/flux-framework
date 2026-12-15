// Sets up a jsdom window as globals, then loads Flux from source.
import { JSDOM } from "jsdom";

export function setupDOM(url = "http://localhost/") {
  const dom = new JSDOM("<!doctype html><html><body></body></html>", { url });
  globalThis.window = dom.window;
  globalThis.document = dom.window.document;
  return dom;
}

export const tick = () => new Promise((r) => setTimeout(r, 0));

export function fresh(html = '<div id="app"></div>') {
  document.body.innerHTML = html;
  return document.body.firstElementChild;
}
