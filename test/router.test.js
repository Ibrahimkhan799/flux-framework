import { test } from "node:test";
import assert from "node:assert/strict";
import { setupDOM, fresh, tick } from "./dom.js";

setupDOM("http://localhost/users/42?tab=info");
const { html, mount, createRouter, useRoute, navigate, Link } = await import("../src/flux.js");

test("router matches params and query, and re-renders on navigate", async () => {
  createRouter([
    { path: "/", component: () => html`home` },
    { path: "/users/:id", component: () => html`user` },
  ]);
  const app = fresh();
  mount(() => {
    const r = useRoute();
    return html`<p>${r.pathname}|${r.params.id ?? ""}|${r.query.tab ?? ""}</p>${Link({ to: "/", children: "home" })}`;
  }, app);
  assert.equal(app.querySelector("p").textContent, "/users/42|42|info");
  await tick();
  navigate("/");
  await tick();
  assert.equal(app.querySelector("p").textContent, "/||");
  navigate("/users/7");
  await tick();
  app.querySelector("a").click();
  await tick();
  assert.equal(window.location.pathname, "/");
  assert.equal(app.querySelector("p").textContent, "/||");
});
