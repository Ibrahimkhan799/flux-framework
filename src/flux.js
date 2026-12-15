/**
 * Flux - A tiny reactive web UI framework
 *
 * - Tagged template literals for templates (values are HTML-escaped)
 * - Functional components with hooks
 * - Real-DOM diffing with keyed list support (no virtual DOM)
 *
 * This file is the single source. `npm run build` produces:
 *   dist/flux.esm.js  (ES module)
 *   dist/flux.cjs     (CommonJS)
 *   dist/flux.js      (browser <script>, exposes window.Flux)
 */

const ELEMENT_NODE = 1;
const TEXT_NODE = 3;
const COMMENT_NODE = 8;

const HANDLER_ATTR_PREFIX = "data-flux-h";
const REF_ATTR = "data-flux-ref";
const KEY_ATTR = "data-key";

const hasDOM = () =>
  typeof window !== "undefined" && typeof document !== "undefined";

// ---------------------------------------------------------------------------
// Escaping
// ---------------------------------------------------------------------------

/**
 * Markup that is trusted and inserted as-is. Produced by `html`, `on`, `ref`,
 * `each`, `raw` and the other helpers. Plain strings are always escaped.
 */
class SafeHTML {
  constructor(value) {
    this.value = String(value);
  }
  toString() {
    return this.value;
  }
}

const safe = (value) => new SafeHTML(value);

/**
 * Escape a value for use in HTML text or in a quoted attribute value.
 * Works without a DOM, so it is also safe on the server.
 */
function escapeHtml(value) {
  return String(value)
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

let warnedAboutFunctions = false;

/**
 * Turn an interpolated value into markup.
 */
function renderValue(value) {
  if (value === null || value === undefined) return "";
  if (value instanceof SafeHTML) return value.value;
  if (Array.isArray(value)) return value.map(renderValue).join("");
  if (typeof value === "function") {
    if (!warnedAboutFunctions) {
      warnedAboutFunctions = true;
      console.warn(
        "[Flux] A function was interpolated into html``. Call it instead " +
          "(${Component()}), or use on('event', fn) for event handlers.",
      );
    }
    return "";
  }
  return escapeHtml(value);
}

// ---------------------------------------------------------------------------
// Core
// ---------------------------------------------------------------------------

class Flux {
  constructor() {
    this.currentComponent = null;
    this.rootElements = new Map();
    this.handlers = null;
    this.handlerSeq = 0;
    this.pendingRefs = [];
    this.refSeq = 0;
    this.contexts = new Map();
    this.contextSubscribers = new Map();
  }

  /**
   * Create a reactive state object using Proxy
   */
  createReactive(target, callback) {
    const handler = {
      get(obj, prop) {
        if (typeof obj[prop] === "object" && obj[prop] !== null) {
          return new Proxy(obj[prop], handler);
        }
        return obj[prop];
      },
      set(obj, prop, value) {
        const oldValue = obj[prop];
        obj[prop] = value;
        if (oldValue !== value && callback) {
          callback();
        }
        return true;
      },
    };
    return new Proxy(target, handler);
  }

  /**
   * Build markup from a tagged template. Interpolated values are escaped
   * unless they are trusted markup (SafeHTML).
   */
  parseTemplate(strings, ...values) {
    let out = "";
    strings.forEach((string, i) => {
      out += string;
      if (i < values.length) out += renderValue(values[i]);
    });
    return safe(out);
  }

  /**
   * Register an event handler for the render in progress; returns its id.
   */
  registerHandler(handler) {
    if (!this.handlers) {
      this.handlers = {};
      this.handlerSeq = 0;
    }
    const id = String(this.handlerSeq++);
    this.handlers[id] = handler;
    return id;
  }

  /**
   * Update the children of `container` to match `content`.
   * The container element itself (its tag and attributes) is never touched.
   */
  updateDOM(container, content, handlers = this.handlers) {
    const doc = container.ownerDocument || document;
    const template = doc.createElement("template");
    template.innerHTML = content == null ? "" : String(content);

    this.patchChildren(container, template.content);
    this.bindEvents(container, handlers || {});
  }

  /**
   * Patch `oldNode` to match `newNode`. Returns the node now in the DOM.
   */
  patch(oldNode, newNode) {
    if (
      oldNode.nodeType !== newNode.nodeType ||
      oldNode.nodeName !== newNode.nodeName
    ) {
      const replacement = newNode.cloneNode(true);
      oldNode.replaceWith(replacement);
      return replacement;
    }

    if (oldNode.nodeType === TEXT_NODE || oldNode.nodeType === COMMENT_NODE) {
      if (oldNode.nodeValue !== newNode.nodeValue) {
        oldNode.nodeValue = newNode.nodeValue;
      }
      return oldNode;
    }

    if (oldNode.nodeType !== ELEMENT_NODE) return oldNode;
    if (oldNode.isEqualNode(newNode)) return oldNode;

    const tag = oldNode.tagName;
    const isFormField =
      tag === "INPUT" || tag === "TEXTAREA" || tag === "SELECT";
    const oldValueAttr = oldNode.getAttribute("value");
    const oldChecked = oldNode.hasAttribute("checked");
    const oldText = tag === "TEXTAREA" ? oldNode.textContent : null;

    // Attributes
    Array.from(oldNode.attributes).forEach((attr) => {
      if (!newNode.hasAttribute(attr.name)) oldNode.removeAttribute(attr.name);
    });
    Array.from(newNode.attributes).forEach((attr) => {
      if (oldNode.getAttribute(attr.name) !== attr.value) {
        oldNode.setAttribute(attr.name, attr.value);
      }
    });

    // Form state lives in properties, not attributes. Only push the template's
    // value into the property when the template changed it, so re-renders for
    // unrelated state do not wipe what the user typed.
    if (isFormField) {
      const newValueAttr = newNode.getAttribute("value");
      if (newValueAttr !== null && newValueAttr !== oldValueAttr) {
        if (oldNode.value !== newValueAttr) oldNode.value = newValueAttr;
      }
      if (oldNode.type === "checkbox" || oldNode.type === "radio") {
        const newChecked = newNode.hasAttribute("checked");
        if (newChecked !== oldChecked) oldNode.checked = newChecked;
      }
    }

    this.patchChildren(oldNode, newNode);

    if (tag === "TEXTAREA" && newNode.textContent !== oldText) {
      oldNode.value = newNode.textContent;
    }

    return oldNode;
  }

  /**
   * Patch the child list of `parent` to match the children of `newParent`.
   * Element children with a `data-key` attribute are matched by key, so they
   * keep their DOM identity (focus, scroll, listeners) when reordered.
   */
  patchChildren(parent, newParent) {
    const keyOf = (node) =>
      node.nodeType === ELEMENT_NODE ? node.getAttribute(KEY_ATTR) : null;

    const oldChildren = Array.from(parent.childNodes);
    const newChildren = Array.from(newParent.childNodes);

    const keyed = new Map();
    const unkeyed = [];
    oldChildren.forEach((child) => {
      const key = keyOf(child);
      if (key !== null && !keyed.has(key)) keyed.set(key, child);
      else unkeyed.push(child);
    });

    let nextUnkeyed = 0;
    newChildren.forEach((newChild, index) => {
      const key = keyOf(newChild);
      let oldChild = null;
      if (key !== null) {
        oldChild = keyed.get(key) || null;
        keyed.delete(key);
      } else {
        while (nextUnkeyed < unkeyed.length && !oldChild) {
          oldChild = unkeyed[nextUnkeyed++];
        }
      }

      const node = oldChild
        ? this.patch(oldChild, newChild)
        : newChild.cloneNode(true);

      const current = parent.childNodes[index] || null;
      if (current !== node) parent.insertBefore(node, current);
    });

    while (parent.childNodes.length > newChildren.length) {
      parent.removeChild(parent.lastChild);
    }
  }

  /**
   * Attach, update or remove event listeners under `container` according to
   * the `data-flux-h<id>="<event>"` attributes written by `on()`.
   */
  bindEvents(container, handlers) {
    container.querySelectorAll("*").forEach((el) => {
      const wanted = {};
      let any = false;
      for (const attr of Array.from(el.attributes)) {
        if (!attr.name.startsWith(HANDLER_ATTR_PREFIX)) continue;
        const fn = handlers[attr.name.slice(HANDLER_ATTR_PREFIX.length)];
        if (typeof fn !== "function") continue;
        (wanted[attr.value] = wanted[attr.value] || []).push(fn);
        any = true;
      }

      const listeners = el._fluxListeners;
      if (!any && !listeners) return;

      if (listeners) {
        Object.keys(listeners).forEach((type) => {
          if (!wanted[type]) {
            el.removeEventListener(type, listeners[type]);
            delete listeners[type];
          }
        });
      }

      el._fluxOn = wanted;
      if (!any) return;

      el._fluxListeners = el._fluxListeners || {};
      Object.keys(wanted).forEach((type) => {
        if (!el._fluxListeners[type]) {
          const listener = (event) => {
            const fns = (el._fluxOn && el._fluxOn[type]) || [];
            fns.forEach((fn) => fn.call(el, event));
          };
          el._fluxListeners[type] = listener;
          el.addEventListener(type, listener);
        }
      });
    });
  }

  /**
   * Mount a component to a DOM element
   */
  mount(component, selector) {
    const container =
      typeof selector === "string"
        ? document.querySelector(selector)
        : selector;

    if (!container) {
      throw new Error(`Container ${selector} not found`);
    }

    const instance = {
      component,
      container,
      state: {},
      effects: [],
      memos: [],
      hookIndex: 0,
      mounted: false,
      rendering: false,
      needsRender: false,
      contextValues: new Map(),
      parent: null,
    };

    this.rootElements.set(container, instance);

    this.render(instance);
    instance.mounted = true;

    return instance;
  }

  /**
   * Render a component instance. Safe to call while another component is
   * rendering; a render requested while this same instance is rendering is
   * run once the current one finishes.
   */
  render(instance) {
    if (instance.rendering) {
      instance.needsRender = true;
      return;
    }

    const saved = {
      currentComponent: this.currentComponent,
      handlers: this.handlers,
      handlerSeq: this.handlerSeq,
      pendingRefs: this.pendingRefs,
      refSeq: this.refSeq,
    };

    instance.rendering = true;
    try {
      let passes = 0;
      do {
        instance.needsRender = false;
        this.currentComponent = instance;
        instance.hookIndex = 0;
        this.handlers = {};
        this.handlerSeq = 0;
        this.pendingRefs = [];
        this.refSeq = 0;

        const content = instance.component();
        this.updateDOM(instance.container, renderValue(content), this.handlers);
        this.processPendingRefs(instance.container);

        if (++passes >= 25 && instance.needsRender) {
          console.error(
            "[Flux] Component kept updating state during render; stopped after 25 passes.",
          );
          break;
        }
      } while (instance.needsRender);
    } finally {
      instance.rendering = false;
      Object.assign(this, saved);
    }

    this.flushEffects(instance);
  }

  /**
   * Run cleanups and schedule the effects whose dependencies changed.
   */
  flushEffects(instance) {
    instance.effects.forEach((effect) => {
      if (!effect || !effect.dirty) return;
      effect.dirty = false;

      if (typeof effect.cleanup === "function") {
        try {
          effect.cleanup();
        } catch (err) {
          console.error("[Flux effect cleanup error]", err);
        }
        effect.cleanup = null;
      }

      effect.pending = true;
      Promise.resolve().then(() => {
        effect.pending = false;
        // A newer render replaced this effect before it ran: skip it.
        if (effect.superseded) return;
        try {
          const cleanup = effect.callback();
          effect.cleanup = typeof cleanup === "function" ? cleanup : null;
        } catch (err) {
          console.error("[Flux effect run error]", err);
        }
      });
    });
  }

  /**
   * Process pending refs and attach them to DOM elements
   */
  processPendingRefs(container) {
    this.pendingRefs.forEach(({ refId, ref }) => {
      const element = container.querySelector(`[${REF_ATTR}="${refId}"]`);
      if (element) {
        element.removeAttribute(REF_ATTR);
        ref.current = element;
      }
    });
    this.pendingRefs = [];
  }

  /**
   * Create a component
   */
  createComponent(fn) {
    return fn;
  }
}

// Create global Flux instance
const flux = new Flux();

/**
 * Template literal tag for creating HTML. Interpolated values are escaped;
 * nested `html` results and helper output are inserted as markup.
 */
function html(strings, ...values) {
  return flux.parseTemplate(strings, ...values);
}

/**
 * Mark a string as trusted markup. Never pass user input to this.
 */
function raw(markup) {
  return safe(markup == null ? "" : markup);
}

/**
 * Create event handler attribute. Several `on()` calls may target the same
 * element.
 */
function on(eventType, handler) {
  const id = flux.registerHandler(handler);
  return safe(`${HANDLER_ATTR_PREFIX}${id}="${escapeHtml(eventType)}"`);
}

/**
 * useState hook - creates reactive state
 */
function useState(initialValue) {
  const instance = flux.currentComponent;
  if (!instance) {
    throw new Error("useState must be called inside a component");
  }

  const hookIndex = instance.hookIndex++;

  if (!instance.state[hookIndex]) {
    const state = {
      value: typeof initialValue === "function" ? initialValue() : initialValue,
    };

    instance.state[hookIndex] = flux.createReactive(state, () => {
      if (instance.mounted) {
        flux.render(instance);
      }
    });
  }

  const state = instance.state[hookIndex];

  const setState = (newValue) => {
    if (typeof newValue === "function") {
      state.value = newValue(state.value);
    } else {
      state.value = newValue;
    }
  };

  return [state.value, setState];
}

/**
 * useEffect hook - runs side effects
 */
function useEffect(callback, deps) {
  const instance = flux.currentComponent;
  if (!instance) {
    throw new Error("useEffect must be called inside a component");
  }

  const hookIndex = instance.hookIndex++;
  const oldEffect = instance.effects[hookIndex];

  const depsChanged =
    !oldEffect ||
    !deps ||
    !oldEffect.deps ||
    deps.length !== oldEffect.deps.length ||
    deps.some((dep, i) => dep !== oldEffect.deps[i]);

  if (depsChanged) {
    if (oldEffect) oldEffect.superseded = true;
    instance.effects[hookIndex] = {
      callback,
      deps,
      cleanup:
        oldEffect && typeof oldEffect.cleanup === "function"
          ? oldEffect.cleanup
          : null,
      dirty: true,
    };
  }
}

/**
 * useMemo hook - memoizes computed values
 */
function useMemo(callback, deps) {
  const instance = flux.currentComponent;
  if (!instance) {
    throw new Error("useMemo must be called inside a component");
  }

  const hookIndex = instance.hookIndex++;

  const oldMemo = instance.memos[hookIndex];
  const hasChanged =
    !oldMemo ||
    !deps ||
    !oldMemo.deps ||
    deps.length !== oldMemo.deps.length ||
    deps.some((dep, i) => dep !== oldMemo.deps[i]);

  if (hasChanged) {
    const value = callback();
    instance.memos[hookIndex] = { deps, value };
    return value;
  }

  return oldMemo.value;
}

/**
 * useRef hook - creates a reference to DOM elements
 */
function useRef(initialValue = null) {
  const instance = flux.currentComponent;
  if (!instance) {
    throw new Error("useRef must be called inside a component");
  }

  const hookIndex = instance.hookIndex++;

  if (!instance.state[`ref_${hookIndex}`]) {
    instance.state[`ref_${hookIndex}`] = { current: initialValue };
  }

  return instance.state[`ref_${hookIndex}`];
}

/**
 * useReducer hook - Complex state management with reducer pattern
 */
function useReducer(reducer, initialState) {
  const instance = flux.currentComponent;
  if (!instance) {
    throw new Error("useReducer must be called inside a component");
  }

  const hookIndex = instance.hookIndex++;

  if (!instance.state[hookIndex]) {
    const state = { value: initialState };

    instance.state[hookIndex] = flux.createReactive(state, () => {
      if (instance.mounted) {
        flux.render(instance);
      }
    });
  }

  const state = instance.state[hookIndex];

  const dispatch = (action) => {
    state.value = reducer(state.value, action);
  };

  return [state.value, dispatch];
}

/**
 * createContext - Creates a new context for sharing state
 * @param {*} defaultValue - Default value for the context
 */
function createContext(defaultValue) {
  const contextId = Symbol("context");
  flux.contexts.set(contextId, defaultValue);
  flux.contextSubscribers.set(contextId, new Set());

  return {
    id: contextId,
    Provider: (props) => {
      const { value, children } = props;
      const instance = flux.currentComponent;

      if (instance) {
        const oldValue = instance.contextValues.get(contextId);
        instance.contextValues.set(contextId, value);

        if (oldValue !== value && flux.contextSubscribers.has(contextId)) {
          flux.contextSubscribers.get(contextId).forEach((subscriber) => {
            if (subscriber.mounted && subscriber !== instance) {
              flux.render(subscriber);
            }
          });
        }
      }

      return typeof children === "function" ? children() : children;
    },
  };
}

/**
 * useContext hook - Consumes a context value
 */
function useContext(context) {
  const instance = flux.currentComponent;
  if (!instance) {
    throw new Error("useContext must be called inside a component");
  }

  if (!flux.contextSubscribers.has(context.id)) {
    flux.contextSubscribers.set(context.id, new Set());
  }
  flux.contextSubscribers.get(context.id).add(instance);

  let currentInstance = instance;
  while (currentInstance) {
    if (currentInstance.contextValues.has(context.id)) {
      return currentInstance.contextValues.get(context.id);
    }
    currentInstance = currentInstance.parent;
  }

  for (const [, rootInstance] of flux.rootElements) {
    if (rootInstance.contextValues.has(context.id)) {
      return rootInstance.contextValues.get(context.id);
    }
  }

  return flux.contexts.get(context.id);
}

/**
 * when - Conditional rendering helper
 * @param {boolean} condition - Condition to check
 * @param {*} truthy - Content (or function returning content) if true
 * @param {*} falsy - Content (or function returning content) if false
 */
function when(condition, truthy, falsy = "") {
  if (condition) {
    return typeof truthy === "function" ? truthy() : truthy;
  }
  return typeof falsy === "function" ? falsy() : falsy;
}

/**
 * show - Render content only when condition is truthy
 */
function show(condition, content) {
  if (!condition) return "";
  return content;
}

/**
 * classes - Dynamic class name helper
 * @param {...(string|object|any[]|false|null|undefined)} inputs
 * @returns {string} Computed class string
 */
function classes(...inputs) {
  const result = [];

  inputs.forEach((input) => {
    if (!input) return;

    if (typeof input === "string") {
      result.push(input);
    } else if (Array.isArray(input)) {
      result.push(...input.filter(Boolean));
    } else if (typeof input === "object") {
      Object.keys(input).forEach((key) => {
        if (input[key]) {
          result.push(key);
        }
      });
    }
  });

  return result.join(" ");
}

// Properties whose numeric values get a `px` unit.
const PX_PROPERTIES = new Set([
  "width",
  "height",
  "min-width",
  "min-height",
  "max-width",
  "max-height",
  "top",
  "left",
  "right",
  "bottom",
  "margin",
  "margin-top",
  "margin-right",
  "margin-bottom",
  "margin-left",
  "padding",
  "padding-top",
  "padding-right",
  "padding-bottom",
  "padding-left",
  "font-size",
  "border-width",
  "border-radius",
  "gap",
  "row-gap",
  "column-gap",
]);

/**
 * style - Build an inline style string from an object.
 * Use it as an attribute value: `style="${style({ width: 100 })}"`.
 * @param {object} styleObj - Style object with camelCase properties
 * @returns {string} - Inline style string
 */
function style(styleObj) {
  if (!styleObj || typeof styleObj !== "object") {
    return "";
  }

  return Object.keys(styleObj)
    .map((key) => {
      const value = styleObj[key];
      if (value === null || value === undefined || value === false) return "";

      const cssKey = key.startsWith("--")
        ? key
        : key.replace(/([A-Z])/g, "-$1").toLowerCase();
      const cssValue =
        typeof value === "number" && PX_PROPERTIES.has(cssKey)
          ? `${value}px`
          : value;

      return `${cssKey}: ${cssValue}`;
    })
    .filter(Boolean)
    .join("; ");
}

/**
 * Create a ref binding for an element
 */
function ref(refObject) {
  const refId = String(flux.refSeq++);
  flux.pendingRefs.push({ refId, ref: refObject });
  return safe(`${REF_ATTR}="${refId}"`);
}

/**
 * Render a list. The key is added as `data-key` on each item's root element,
 * and the differ uses it to match items when the list changes.
 * @param {Array} items - Array of items to render
 * @param {Function} keyFn - Function to extract unique key from item
 * @param {Function} renderFn - Function to render each item
 */
function each(items, keyFn, renderFn) {
  if (!Array.isArray(items)) {
    return safe("");
  }

  return safe(
    items
      .map((item, index) => {
        const key = keyFn(item, index);
        const markup = renderValue(renderFn(item, index));
        const match = /^\s*<[a-zA-Z][\w:-]*/.exec(markup);
        if (!match || key === null || key === undefined) return markup;
        const head = match[0];
        return `${head} ${KEY_ATTR}="${escapeHtml(key)}"${markup.slice(head.length)}`;
      })
      .join(""),
  );
}

// ---------------------------------------------------------------------------
// Router
// ---------------------------------------------------------------------------

function parseQuery(search) {
  const query = {};
  new URLSearchParams(search).forEach((value, key) => {
    query[key] = value;
  });
  return query;
}

class Router {
  constructor() {
    this.routes = [];
    this.currentRoute = null;
    this.listeners = [];
    this.params = {};

    this.useHashRouting = window.location.protocol === "file:";

    if (this.useHashRouting) {
      window.addEventListener("hashchange", () => this.handleRouteChange());
    } else {
      window.addEventListener("popstate", () => this.handleRouteChange());
    }
  }

  addRoute(path, component) {
    this.routes.push({ path, component, regex: this.pathToRegex(path) });
  }

  pathToRegex(path) {
    const paramNames = [];
    const regexPattern = path
      .replace(/[.*+?^${}()|[\]\\]/g, "\\$&")
      .replace(/\//g, "\\/")
      .replace(/:(\w+)/g, (_, paramName) => {
        paramNames.push(paramName);
        return "([^\\/]+)";
      });

    return { regex: new RegExp(`^${regexPattern}$`), paramNames };
  }

  matchRoute(path) {
    for (const route of this.routes) {
      const match = path.match(route.regex.regex);
      if (match) {
        const params = {};
        route.regex.paramNames.forEach((name, index) => {
          params[name] = decodeURIComponent(match[index + 1]);
        });
        return { route, params };
      }
    }
    return null;
  }

  /**
   * Current location split into path and query string.
   */
  location() {
    if (this.useHashRouting) {
      const hash = window.location.hash.slice(1) || "/";
      const [path, search = ""] = hash.split("?");
      return { path: path || "/", search };
    }
    return {
      path: window.location.pathname,
      search: window.location.search,
    };
  }

  navigate(path) {
    if (this.useHashRouting) {
      window.location.hash = path;
    } else {
      window.history.pushState({}, "", path);
      this.handleRouteChange();
    }
  }

  handleRouteChange() {
    const match = this.matchRoute(this.location().path);

    if (match) {
      this.currentRoute = match.route;
      this.params = match.params;
    } else {
      this.currentRoute = null;
      this.params = {};
    }

    this.listeners.forEach((listener) => listener());
  }

  subscribe(listener) {
    this.listeners.push(listener);
    return () => {
      this.listeners = this.listeners.filter((l) => l !== listener);
    };
  }

  getCurrentRoute() {
    const { path, search } = this.location();
    return {
      path,
      pathname: path,
      params: this.params,
      query: parseQuery(search),
      route: this.currentRoute,
    };
  }
}

// Created on first use, so importing Flux works outside the browser.
let routerInstance = null;

function getRouter() {
  if (!routerInstance) {
    if (!hasDOM()) {
      throw new Error(
        "[Flux] The router needs a browser environment (window is not defined).",
      );
    }
    routerInstance = new Router();
  }
  return routerInstance;
}

/**
 * createRouter - Define routes for the application
 */
function createRouter(routes) {
  const router = getRouter();
  routes.forEach(({ path, component }) => {
    router.addRoute(path, component);
  });
  router.handleRouteChange();
  return router;
}

/**
 * useRoute hook - Get current route information
 */
function useRoute() {
  const instance = flux.currentComponent;
  const router = getRouter();

  useEffect(() => {
    if (!instance) return;

    return router.subscribe(() => {
      if (instance.mounted) {
        Promise.resolve().then(() => {
          try {
            flux.render(instance);
          } catch (err) {
            console.error("[Flux router re-render error]", err);
          }
        });
      }
    });
  }, [instance]);

  return router.getCurrentRoute();
}

/**
 * Link component - Navigation link
 */
function Link(props) {
  const { to, children, className = "" } = props;

  const handleClick = (e) => {
    e.preventDefault();
    getRouter().navigate(to);
  };

  return html`
    <a href="${to}" ${on("click", handleClick)} class="${className}">
      ${typeof children === "function" ? children() : children}
    </a>
  `;
}

/**
 * navigate - Programmatic navigation
 */
function navigate(path) {
  getRouter().navigate(path);
}

/**
 * Mount a component to the DOM
 */
function mount(component, selector) {
  return flux.mount(component, selector);
}

/**
 * Create a component
 */
function createComponent(fn) {
  return flux.createComponent(fn);
}

/**
 * createPortal - Render content to a different DOM location
 * @param {*} children - Content to render
 * @param {string|HTMLElement} target - Target element or selector
 */
function createPortal(children, target) {
  const targetElement =
    typeof target === "string" ? document.querySelector(target) : target;

  if (!targetElement) {
    console.error(`Portal target not found: ${target}`);
    return safe("");
  }

  const instance = flux.currentComponent;
  const componentId = instance ? instance.hookIndex++ : Math.random();
  const portalId = `flux-portal-${componentId}`;

  const markup = renderValue(children);
  const capturedHandlers = { ...(flux.handlers || {}) };

  const findContainer = () =>
    Array.from(targetElement.children).find(
      (el) => el.getAttribute("data-portal-id") === portalId,
    );

  if (markup.trim() === "") {
    setTimeout(() => {
      const portalContainer = findContainer();
      if (portalContainer) portalContainer.remove();
    }, 0);
    return safe("");
  }

  // Render the portal after the current render completes
  setTimeout(() => {
    let portalContainer = findContainer();

    if (!portalContainer) {
      portalContainer = document.createElement("div");
      portalContainer.setAttribute("data-portal-id", portalId);
      targetElement.appendChild(portalContainer);
    }

    flux.updateDOM(portalContainer, markup, capturedHandlers);
  }, 0);

  return html`<div data-portal-marker="${portalId}" style="display: none;"></div>`;
}

/**
 * createErrorBoundary - Create an error boundary to catch component errors
 * @param {Function} fallback - Fallback UI function that receives error
 */
function createErrorBoundary(fallback) {
  return (props) => {
    const { children } = props;
    const [error, setError] = useState(null);

    if (error) {
      return typeof fallback === "function" ? fallback(error) : fallback;
    }

    try {
      return typeof children === "function" ? children() : children;
    } catch (err) {
      setError(err);
      console.error("[Flux Error Boundary]", err);
      return typeof fallback === "function" ? fallback(err) : fallback;
    }
  };
}

export {
  html,
  raw,
  on,
  useState,
  useEffect,
  useMemo,
  useRef,
  useReducer,
  ref,
  each,
  mount,
  createComponent,
  createContext,
  useContext,
  when,
  show,
  classes,
  style,
  createRouter,
  useRoute,
  Link,
  navigate,
  createPortal,
  createErrorBoundary,
};
