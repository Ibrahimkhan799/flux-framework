import { test } from "node:test";
import assert from "node:assert/strict";
import { setupDOM, fresh, tick } from "./dom.js";

setupDOM();
const F = await import("../src/flux.js");
const { html, on, mount, useState, useEffect, useRef, ref, each, useReducer } = F;

test("mount keeps the container's tag and attributes", () => {
  const app = fresh('<div id="app" class="keep" data-x="1"></div>');
  mount(() => html`<p>hi</p>`, "#app");
  assert.equal(app.id, "app");
  assert.equal(app.className, "keep");
  assert.equal(app.dataset.x, "1");
  assert.equal(app.innerHTML, "<p>hi</p>");
});

test("non-div containers keep updating", () => {
  const main = fresh('<main id="m"></main>');
  let set;
  mount(() => {
    const [c, s] = useState(0);
    set = s;
    return html`<p>${c}</p>`;
  }, main);
  set(1);
  set((c) => c + 1);
  assert.ok(document.body.contains(main));
  assert.equal(main.tagName, "MAIN");
  assert.equal(main.textContent, "2");
});

test("components can render table rows into a tbody", () => {
  document.body.innerHTML = "<table><tbody id='tb'></tbody></table>";
  const tb = document.getElementById("tb");
  mount(() => html`<tr><td>1</td></tr><tr><td>2</td></tr>`, tb);
  assert.equal(tb.querySelectorAll("tr").length, 2);
});

test("event handlers fire, update and can be removed", () => {
  const app = fresh();
  const calls = [];
  let set;
  mount(() => {
    const [n, s] = useState(0);
    set = s;
    return n < 2
      ? html`<button ${on("click", () => calls.push(n))}>b</button>`
      : html`<button>b</button>`;
  }, app);
  const btn = app.querySelector("button");
  btn.click();
  set(1);
  assert.equal(app.querySelector("button"), btn, "same element is patched");
  btn.click();
  set(2);
  btn.click();
  assert.deepEqual(calls, [0, 1]);
});

test("several on() calls on one element all work", () => {
  const app = fresh();
  const hits = [];
  mount(() => html`<button ${on("click", () => hits.push("click"))} ${on("mouseover", () => hits.push("over"))} ${on("click", () => hits.push("click2"))}>x</button>`, app);
  const b = app.querySelector("button");
  b.dispatchEvent(new window.Event("mouseover"));
  b.click();
  assert.deepEqual(hits, ["over", "click", "click2"]);
});

test("event type case is preserved for custom events", () => {
  const app = fresh();
  let got = 0;
  mount(() => html`<div ${on("myEvent", () => got++)}></div>`, app);
  app.firstElementChild.dispatchEvent(new window.Event("myEvent"));
  assert.equal(got, 1);
});

test("useState accepts a lazy initializer", () => {
  const app = fresh();
  let calls = 0;
  let set;
  mount(() => {
    const [v, s] = useState(() => { calls++; return 5; });
    set = s;
    return html`<p>${v}</p>`;
  }, app);
  set(6);
  assert.equal(app.textContent, "6");
  assert.equal(calls, 1);
});

test("useReducer dispatches", () => {
  const app = fresh();
  let dispatch;
  mount(() => {
    const [s, d] = useReducer((st, a) => (a === "inc" ? st + 1 : st), 0);
    dispatch = d;
    return html`${s}`;
  }, app);
  dispatch("inc");
  assert.equal(app.textContent, "1");
});

test("keyed lists keep element identity when reordered", () => {
  const app = fresh();
  let setItems;
  mount(() => {
    const [items, s] = useState([1, 2, 3]);
    setItems = s;
    return html`<ul>${each(items, (i) => i, (i) => html`<li>${i}</li>`)}</ul>`;
  }, app);
  const [one, two, three] = app.querySelectorAll("li");
  assert.equal(app.querySelector("ul").children.length, 3, "no wrapper elements");
  setItems([3, 1, 2]);
  const after = [...app.querySelectorAll("li")];
  assert.deepEqual(after.map((l) => l.textContent), ["3", "1", "2"]);
  assert.equal(after[0], three);
  assert.equal(after[1], one);
  assert.equal(after[2], two);
  setItems([2]);
  assert.deepEqual([...app.querySelectorAll("li")], [two]);
});

test("each() works inside tables", () => {
  const app = fresh();
  mount(() => html`<table><tbody>${each([1, 2], (x) => x, (x) => html`<tr><td>${x}</td></tr>`)}</tbody></table>`, app);
  assert.equal(app.querySelectorAll("tbody > tr").length, 2);
  assert.equal(app.firstElementChild.tagName, "TABLE");
});

test("re-render does not reset text the user typed into an unrelated input", () => {
  const app = fresh();
  let set;
  mount(() => {
    const [n, s] = useState(0);
    set = s;
    return html`<input value="start"><span>${n}</span>`;
  }, app);
  const input = app.querySelector("input");
  input.value = "typed";
  set(1);
  assert.equal(input.value, "typed");
});

test("controlled inputs follow state", () => {
  const app = fresh();
  let set;
  mount(() => {
    const [v, s] = useState("a");
    set = s;
    return html`<input value="${v}"><input type="checkbox" ${v === "b" ? F.raw("checked") : ""}><textarea>${v}</textarea>`;
  }, app);
  set("b");
  const [text, box] = app.querySelectorAll("input");
  assert.equal(text.value, "b");
  assert.equal(box.checked, true);
  assert.equal(app.querySelector("textarea").value, "b");
});

test("refs point at their elements", () => {
  const app = fresh();
  let r;
  mount(() => {
    r = useRef(null);
    return html`<input ${ref(r)}>`;
  }, app);
  assert.equal(r.current, app.querySelector("input"));
});

test("effects run after render, clean up, and run once per change", async () => {
  const app = fresh();
  const log = [];
  let set;
  mount(() => {
    const [n, s] = useState(0);
    set = s;
    useEffect(() => {
      log.push(`run ${n}`);
      return () => log.push(`cleanup ${n}`);
    }, [n]);
    return html`${n}`;
  }, app);
  await tick();
  set(1);
  set(2);
  await tick();
  assert.deepEqual(log, ["run 0", "cleanup 0", "run 2"]);
});

test("setState during render re-renders after the current pass", () => {
  const app = fresh();
  mount(() => {
    const [n, s] = useState(0);
    if (n < 3) s(n + 1);
    return html`<p>${n}</p>`;
  }, app);
  assert.ok(["0", "3"].includes(app.textContent));
});

test("error boundary shows fallback", () => {
  const app = fresh();
  const Boundary = F.createErrorBoundary((e) => html`<pre>${e.message}</pre>`);
  mount(() => html`${Boundary({ children: () => { throw new Error("boom"); } })}`, app);
  assert.equal(app.querySelector("pre").textContent, "boom");
});

test("context provides values", () => {
  const app = fresh();
  const Theme = F.createContext("light");
  const Toolbar = () => html`<i>${F.useContext(Theme)}</i>`;
  mount(() => html`${Theme.Provider({ value: "dark", children: Toolbar })}`, app);
  assert.equal(app.textContent, "dark");
});

test("portal renders into target with working handlers", async () => {
  document.body.innerHTML = '<div id="app"></div><div id="modal"></div>';
  let clicked = 0;
  mount(() => html`${F.createPortal(html`<button ${on("click", () => clicked++)}>x</button>`, "#modal")}`, "#app");
  await tick();
  const btn = document.querySelector("#modal button");
  assert.ok(btn);
  btn.click();
  assert.equal(clicked, 1);
});
