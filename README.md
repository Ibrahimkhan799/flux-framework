# ⚡ Flux

 A tiny, reactive web UI framework with **no JSX** and **no virtual DOM**.
 Write components as plain functions, compose UI with tagged template literals, and let Flux patch the real DOM when state changes.

 ![License: MIT](https://img.shields.io/badge/License-MIT-blue.svg)
 ![npm](https://img.shields.io/npm/v/%40ibrahimkhan%2Fflux)
 ![Bundle Size](https://img.shields.io/bundlephobia/minzip/%40ibrahimkhan%2Fflux)

---

## 🚀 Features

- ⚡ No build step required — runs directly in the browser
- 🧩 Zero external dependencies
- 💡 Familiar API — `html`, `on`, `mount`, `hooks`, `context`, `router`, `portals`
- 🔁 Patches the real DOM in place, with keyed lists (no VDOM)
- 🛡️ Interpolated values are HTML-escaped by default
- 🪶 Lightweight (< 5 KB gzipped)
- 🧠 React-like hooks

---

## 📦 Installation

### Via NPM (recommended)
```bash
npm install @ibrahimkhan/flux
````

Then import in your app:

```js
import { html, mount, useState } from "@ibrahimkhan/flux";
```

CommonJS works too:

```js
const { html, mount, useState } = require("@ibrahimkhan/flux");
```

### Via CDN

Use Flux directly in the browser with no build tools:

```html
<script type="module">
  import { html, mount, useState } from "https://cdn.jsdelivr.net/npm/@ibrahimkhan/flux/dist/flux.esm.js";
</script>
```

---

## 🏁 Quick Start

```html
<!doctype html>
<html>
  <head>
    <meta charset="utf-8" />
    <title>Flux App</title>
    <!-- dist/flux.js defines window.Flux -->
    <script src="https://cdn.jsdelivr.net/npm/@ibrahimkhan/flux/dist/flux.js"></script>
  </head>
  <body>
    <div id="app"></div>

    <script>
      const { html, on, mount, useState } = window.Flux;

      function Counter() {
        const [count, setCount] = useState(0);

        return html`
          <section>
            <h1>Count: ${count}</h1>
            <div class="flex gap-2">
              <button ${on('click', () => setCount((c) => c - 1))}>-</button>
              <button ${on('click', () => setCount(0))}>Reset</button>
              <button ${on('click', () => setCount((c) => c + 1))}>+</button>
            </div>
          </section>
        `;
      }

      mount(Counter, '#app');
    </script>
  </body>
</html>
```

---

## 🧠 Core Concepts

### Components

Components are plain functions. They may receive a single props object.
A component is called like a function inside its parent's template, and its
hooks belong to the component passed to `mount`, so call hooks in the same
order on every render.

```js
function Hello({ name = 'World' }) {
  return html`<h1>Hello, ${name}!</h1>`;
}
```

### Templates: `html`

Use tagged template literals to construct UI declaratively.

Every interpolated value is **HTML-escaped**, so user input is always shown as
text. Results of `html`, and of helpers such as `on`, `ref`, `each` and `raw`,
are trusted markup and are inserted as HTML. Arrays are joined, and `null` and
`undefined` render nothing. Always quote attribute values (`class="${x}"`).

```js
const view = html`
  <article>
    <h2>${title}</h2>
    <p>${content}</p>
  </article>
`;
```

If you need to insert HTML you trust (never user input), wrap it in `raw()`:

```js
html`<div>${raw(trustedMarkupFromYourCMS)}</div>`;
```

### Events: `on`

Attach events using the `on(type, handler)` helper. An element can have
several `on()` calls.

```js
html`
  <button ${on('click', handleClick)}>Click</button>
  <input ${on('input', (e) => setValue(e.target.value))} />
`;
```

### Mounting: `mount`

Render a component into a DOM node or selector. Flux renders into the
container's children; the container element and its attributes are left as
they are. `mount` returns the component instance.

```js
mount(App, '#root');
mount(Widget, document.getElementById('widget'));
```

---

## 🔄 Hooks

### useState

Reactive state with functional updates. The initial value may be a function,
which is called once.

```js
const [count, setCount] = useState(0);
setCount((c) => c + 1);
const [rows] = useState(() => expensiveInitialRows());
```

### useReducer

Reducer-based state for complex transitions.

```js
const [state, dispatch] = useReducer(reducer, { count: 0 });
dispatch({ type: 'inc' });
```

### useEffect

Run side effects when dependencies change.

```js
useEffect(() => {
  const id = setInterval(() => setTick((t) => t + 1), 1000);
  return () => clearInterval(id);
}, [enabled]);
```

### useMemo / useRef

```js
const total = useMemo(() => items.reduce((a, b) => a + b, 0), [items]);
const inputRef = useRef(null);
html`<input ${ref(inputRef)} />`;
```

---

## 🌐 Context

```js
const ThemeContext = createContext('light');

function Toolbar() {
  const theme = useContext(ThemeContext);
  return html`<div data-theme="${theme}">Toolbar</div>`;
}

function App() {
  return html`${ThemeContext.Provider({ value: 'dark', children: Toolbar })}`;
}
```

---

## 🧩 Lists & Conditionals

```js
html`
  <ul>
    ${each(users, (u) => u.id, (u) => html`<li>${u.name}</li>`)}
  </ul>

  ${when(loading, html`<p>Loading…</p>`, html`<p>Done</p>`)}
`;
```

`each` adds the key as a `data-key` attribute on each item's root element (no
wrapper element is added, so it works inside `<ul>` and `<table>`). When the
list changes, items are matched by key, so they keep their DOM element, focus
and listeners when reordered.

---

## 🧰 Utilities

```js
const btn = classes('btn', active && 'btn-active');
html`<button class="${btn}">Save</button>`;

html`<div style="${style({ width: 100, background: '#eee' })}"></div>`;
```

---

## 🧭 Router

```js
createRouter([
  { path: '/', component: HomePage },
  { path: '/about', component: AboutPage },
]);

function Header() {
  const route = useRoute();
  // route: { path, pathname, params, query, route }
  return html`<p>Path: ${route.pathname}, id: ${route.params.id}</p>`;
}
```

Pages opened from `file://` use hash routing (`#/about`); otherwise the History
API is used. The router needs a browser: calling it in Node throws.

---

## 🌀 Portals

```js
function Modal({ open, onClose, children }) {
  // Call createPortal on every render; empty content removes the portal.
  return createPortal(
    open
      ? html`
          <div class="backdrop" ${on('click', onClose)}></div>
          <div class="modal">${children}</div>
        `
      : '',
    document.body
  );
}
```

---

## 🧱 Error Boundaries

```js
const ErrorBoundary = createErrorBoundary((error) =>
  html`<pre class="text-red-600">${String(error)}</pre>`
);

function App() {
  return html`${ErrorBoundary({ children: BuggyComponent })}`;
}
```

---

## ⚙️ TypeScript Support

Flux ships with **`dist/flux.d.ts`**, which types every export, including
`useState`, `useReducer`, `useEffect` and the router. With a `<script>` tag,
the same types are available on the global `Flux`.

---

## ⚡ Comparison

| Feature                 | Flux | React | Solid |
| ----------------------- | :--: | :---: | :---: |
| Build step required     |   ❌  |   ✅   |   ✅   |
| Virtual DOM             |   ❌  |   ✅   |   ❌   |
| Fine-grained reactivity |   ❌  |   ❌   |   ✅   |
| File size (<5 KB gzip)  |   ✅  |   ❌   |   ✅   |
| Hooks API               |   ✅  |   ✅   |   ✅   |
| Template literals       |   ✅  |   ❌   |   ✅   |

---

## 🧱 Project Structure

```bash
flux-framework/
├─ src/
│  └─ flux.js        # the only source file (ES module)
├─ dist/             # built by `npm run build`
│  ├─ flux.esm.js    # ES module (import)
│  ├─ flux.cjs       # CommonJS (require)
│  ├─ flux.js        # <script> tag, defines window.Flux
│  └─ flux.d.ts      # TypeScript types
├─ test/             # jsdom tests, run with `npm test`
├─ package.json
└─ README.md
```

---

## 💡 Patterns & Best Practices

* Use functional updates: `setCount(c => c + 1)`
* Always provide stable keys for lists
* Keep effects pure and narrowly scoped
* Avoid recreating handlers inside templates unnecessarily
* Use `useMemo` to optimize expensive computations

---

## 🛠️ Known Limitations

* Each `mount` is one component instance: nested components share its hooks
  and the whole instance re-renders when its state changes
* Hooks must be called unconditionally in order
* No `unmount` yet, so effect cleanups only run when an effect re-runs
* No built-in async data primitives (use effects)
* No SSR yet (planned). `html` works in Node and returns escaped markup, but
  `mount` and the router need a browser

---

## 🧰 Known Issues & Recommended Improvements

* Optimize effect dependency tracking
* Add re-entrancy guards for nested renders
* Improve router update isolation
* Warn on duplicate `createRouter` calls
* Add development diagnostics

---

## 🤝 Contributing

Pull requests and suggestions are welcome!

1. Fork the repo
2. Create a new branch
3. Edit `src/flux.js`, then run `npm test` (it builds `dist/` and runs the tests)
4. Commit and push your changes
5. Submit a PR

---

## 🙏 Credits

Flux draws inspiration from:

* **React** for the hooks model
* **lit-html** for tagged template rendering

---

## 🕒 Changelog

### Unreleased

* **Breaking:** interpolated strings are always HTML-escaped, including ones
  that contain `<`. Use `html` or `raw()` for markup.
* Fixed `dist/flux.js` leaving `window.Flux` undefined.
* `mount` no longer strips the container's attributes or breaks when the
  container is not a `<div>`.
* Several `on()` calls on one element now all work, and event names keep
  their case.
* `each` no longer wraps items in `<div>`s and now uses keys when diffing.
* `useState` accepts an initializer function.
* Importing in Node no longer throws; added a CommonJS build (`dist/flux.cjs`).
* `useRoute()` now also returns `pathname` and `query`.
* Types rewritten to match the implementation.
* Added a test suite.

### v0.1.0

* Initial release with `html`, `on`, `mount`, and core hooks.

---

## 📄 License

MIT © [Ibrahim Khan](https://github.com/Ibrahimkhan799)
