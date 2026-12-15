import { test } from "node:test";
import assert from "node:assert/strict";
import { setupDOM, fresh } from "./dom.js";

setupDOM();
const { html, raw, mount, each, classes, style, when } = await import("../src/flux.js");

test("interpolated strings are escaped, even when they contain <", () => {
  const app = fresh();
  const name = "<img src=x onerror=alert(1)>";
  mount(() => html`<p>Hello ${name}</p>`, app);
  assert.equal(app.querySelector("img"), null);
  assert.equal(app.querySelector("p").textContent, `Hello ${name}`);
});

test("quotes cannot break out of attribute values", () => {
  const app = fresh();
  const value = '" autofocus onfocus="alert(1)';
  mount(() => html`<input value="${value}" title='${"' x='y"}'>`, app);
  const input = app.querySelector("input");
  assert.equal(input.getAttribute("value"), value);
  assert.equal(input.hasAttribute("onfocus"), false);
  assert.equal(input.hasAttribute("x"), false);
});

test("nested html, arrays and helpers are inserted as markup", () => {
  const app = fresh();
  const items = ["a", "<b>"];
  mount(
    () => html`<ul>${items.map((i) => html`<li>${i}</li>`)}</ul>
      ${when(true, html`<em>yes</em>`)}${raw("<hr>")}`,
    app,
  );
  assert.deepEqual([...app.querySelectorAll("li")].map((l) => l.textContent), ["a", "<b>"]);
  assert.ok(app.querySelector("em"));
  assert.ok(app.querySelector("hr"));
});

test("null and undefined render nothing; numbers render as text", () => {
  const app = fresh();
  mount(() => html`<p>${null}${undefined}${0}</p>`, app);
  assert.equal(app.querySelector("p").textContent, "0");
});

test("classes and style output is escaped inside attributes", () => {
  const app = fresh();
  mount(
    () => html`<div class="${classes("a", { b: true, c: false }, ["d"])}"
      style="${style({ width: 10, fontFamily: '"Inter"', zIndex: 2, borderTopStyle: "solid" })}"></div>`,
    app,
  );
  const div = app.querySelector("div");
  assert.equal(div.className, "a b d");
  assert.equal(div.style.width, "10px");
  assert.equal(div.style.zIndex, "2");
  assert.equal(div.style.borderTopStyle, "solid");
  assert.match(div.getAttribute("style"), /font-family: "Inter"/);
});

test("each() escapes keys and item text", () => {
  const app = fresh();
  mount(() => html`<ul>${each([{ id: '"x', t: "<i>" }], (i) => i.id, (i) => html`<li>${i.t}</li>`)}</ul>`, app);
  const li = app.querySelector("li");
  assert.equal(li.getAttribute("data-key"), '"x');
  assert.equal(li.textContent, "<i>");
});
