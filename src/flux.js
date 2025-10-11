(function (global, factory) {
  if (typeof module === "object" && typeof module.exports === "object") {
    module.exports = factory();
  } else if (typeof define === "function" && define.amd) {
    define(factory);
  } else {
    global.Flux = factory();
  }
})(typeof window !== "undefined" ? window : this, function () {
  "use strict";

  /**
   * Flux - A Reactive Web Framework
   *
   * Core Features:
   * - Proxy-based reactivity
   * - Tagged template literals for templates
   * - Efficient DOM diffing
   * - Functional components with hooks
   */

  class Flux {
    constructor() {
      this.currentComponent = null;
      this.componentInstances = new WeakMap();
      this.rootElements = new Map();
      this.pendingRefs = [];
      this.contexts = new Map();
      this.contextProviders = new WeakMap();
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
     * Parse template literal into DOM structure
     */
    parseTemplate(strings, ...values) {
      let html = "";
      strings.forEach((string, i) => {
        html += string;
        if (i < values.length) {
          const value = values[i];
          if (typeof value === "function") {
            const handlerId = `flux-handler-${Math.random().toString(36).substr(2, 9)}`;
            this.eventHandlers = this.eventHandlers || {};
            this.eventHandlers[handlerId] = value;
            html += handlerId;
          } else if (Array.isArray(value)) {
            html += value.join("");
          } else if (value === null || value === undefined) {
            html += "";
          } else if (typeof value === "string" && value.includes("<")) {
            html += value;
          } else {
            html += this.escapeHtml(String(value));
          }
        }
      });
      return html;
    }

    /**
     * Escape HTML to prevent XSS
     */
    escapeHtml(text) {
      const div = document.createElement("div");
      div.textContent = text;
      return div.innerHTML;
    }

    /**
     * Efficiently update DOM by comparing old and new content
     */
    updateDOM(container, newContent) {
      const tempDiv = document.createElement("div");
      tempDiv.innerHTML = newContent;

      this.diffAndPatch(container, tempDiv);
      this.attachEventHandlers(container);
    }

    /**
     * Diff and patch DOM nodes
     */
    diffAndPatch(oldNode, newNode) {
      // If nodes are the same, skip
      if (oldNode.isEqualNode(newNode)) return;

      // Replace if node types differ
      if (oldNode.nodeName !== newNode.nodeName) {
        oldNode.replaceWith(newNode.cloneNode(true));
        return;
      }

      // Update text content
      if (oldNode.nodeType === Node.TEXT_NODE) {
        if (oldNode.textContent !== newNode.textContent) {
          oldNode.textContent = newNode.textContent;
        }
        return;
      }

      // Update attributes
      if (oldNode.nodeType === Node.ELEMENT_NODE) {
        const preservedAttrs = ["data-portal-id", "data-portal-marker"];

        // Remove old attributes (except preserved ones)
        Array.from(oldNode.attributes).forEach((attr) => {
          if (
            !preservedAttrs.includes(attr.name) &&
            !newNode.hasAttribute(attr.name)
          ) {
            oldNode.removeAttribute(attr.name);
          }
        });

        // Add/update new attributes (except preserved ones)
        Array.from(newNode.attributes).forEach((attr) => {
          if (
            !preservedAttrs.includes(attr.name) &&
            oldNode.getAttribute(attr.name) !== attr.value
          ) {
            oldNode.setAttribute(attr.name, attr.value);
          }
        });

        // For input/textarea/select elements, update the value property directly
        if (
          oldNode.tagName === "INPUT" ||
          oldNode.tagName === "TEXTAREA" ||
          oldNode.tagName === "SELECT"
        ) {
          if (
            newNode.hasAttribute("value") &&
            oldNode.value !== newNode.getAttribute("value")
          ) {
            oldNode.value = newNode.getAttribute("value");
          }

          // Handle checkbox/radio checked state
          if (oldNode.type === "checkbox" || oldNode.type === "radio") {
            const shouldBeChecked = newNode.hasAttribute("checked");
            if (oldNode.checked !== shouldBeChecked) {
              oldNode.checked = shouldBeChecked;
            }
          }
        }
      }

      // Diff children
      const oldChildren = Array.from(oldNode.childNodes);
      const newChildren = Array.from(newNode.childNodes);
      const maxLength = Math.max(oldChildren.length, newChildren.length);

      for (let i = 0; i < maxLength; i++) {
        if (!oldChildren[i]) {
          oldNode.appendChild(newChildren[i].cloneNode(true));
        } else if (!newChildren[i]) {
          oldNode.removeChild(oldChildren[i]);
        } else {
          this.diffAndPatch(oldChildren[i], newChildren[i]);
        }
      }
    }

    /**
     * Attach event handlers to DOM elements
     */
    attachEventHandlers(container) {
      if (!this.eventHandlers) return;

      Object.keys(this.eventHandlers).forEach((handlerId) => {
        const elements = container.querySelectorAll(
          `[data-handler="${handlerId}"]`,
        );
        elements.forEach((element) => {
          const eventType = element.getAttribute("data-event");
          element.removeAttribute("data-handler");
          element.removeAttribute("data-event");

          // Remove old listener if exists
          if (element._fluxHandler) {
            element.removeEventListener(eventType, element._fluxHandler);
          }

          // Add new listener
          element._fluxHandler = this.eventHandlers[handlerId];
          element.addEventListener(eventType, element._fluxHandler);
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

      // Create component instance
      const instance = {
        component,
        container,
        state: {},
        effects: [],
        memos: [],
        hookIndex: 0,
        mounted: false,
        contextValues: new Map(),
        parent: null, // Added parent reference for context lookup
      };

      this.componentInstances.set(container, instance);
      this.rootElements.set(container, instance);

      // Initial render
      this.render(instance);
      instance.mounted = true;

      return instance;
    }

    /**
     * Render a component instance
     */
    render(instance) {
      this.currentComponent = instance;
      instance.hookIndex = 0;
      this.eventHandlers = {};
      this.pendingRefs = [];

      const content = instance.component();
      this.updateDOM(instance.container, content);

      this.processPendingRefs(instance.container);

      // Run only dirty effects after render commits
      instance.effects.forEach((effect) => {
        if (!effect || !effect.dirty) return;

        // run previous cleanup if provided
        if (typeof effect.cleanup === "function") {
          try {
            effect.cleanup();
          } catch (err) {
            console.error("[Flux effect cleanup error]", err);
          }
          effect.cleanup = null;
        }

        const run = () => {
          try {
            const cleanup = effect.callback();
            effect.cleanup = typeof cleanup === "function" ? cleanup : null;
          } catch (err) {
            console.error("[Flux effect run error]", err);
          } finally {
            effect.dirty = false;
          }
        };

        Promise.resolve().then(run);
      });

      this.currentComponent = null;
    }

    /**
     * Process pending refs and attach them to DOM elements
     */
    processPendingRefs(container) {
      this.pendingRefs.forEach(({ refId, ref }) => {
        const element = container.querySelector(`[data-ref="${refId}"]`);
        if (element) {
          element.removeAttribute("data-ref");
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
   * Template literal tag for creating HTML
   */
  function html(strings, ...values) {
    return flux.parseTemplate(strings, ...values);
  }

  /**
   * Create event handler attribute
   */
  function on(eventType, handler) {
    const handlerId = `flux-handler-${Math.random().toString(36).substr(2, 9)}`;
    flux.eventHandlers = flux.eventHandlers || {};
    flux.eventHandlers[handlerId] = handler;
    return `data-handler="${handlerId}" data-event="${eventType}"`;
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
      const state = { value: initialValue };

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
      !oldEffect || !deps || deps.some((dep, i) => dep !== oldEffect.deps[i]);

    if (depsChanged) {
      // Replace/update the effect and mark it dirty to run after commit
      instance.effects[hookIndex] = {
        callback,
        deps,
        cleanup:
          oldEffect && typeof oldEffect.cleanup === "function"
            ? oldEffect.cleanup
            : null,
        dirty: true,
      };
    } else {
      // Keep existing effect; ensure it's not marked to re-run
      if (oldEffect) oldEffect.dirty = false;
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
      !oldMemo || !deps || deps.some((dep, i) => dep !== oldMemo.deps[i]);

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
      const newState = reducer(state.value, action);
      state.value = newState;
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
            const subscribers = flux.contextSubscribers.get(contextId);
            const savedCurrentComponent = flux.currentComponent;

            subscribers.forEach((subscriber) => {
              if (subscriber.mounted && subscriber !== instance) {
                flux.render(subscriber);
              }
            });

            flux.currentComponent = savedCurrentComponent;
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
   * @param {string|Function} truthy - Content to render if true
   * @param {string|Function} falsy - Content to render if false
   */
  function when(condition, truthy, falsy = "") {
    if (condition) {
      return typeof truthy === "function" ? truthy() : truthy;
    }
    return typeof falsy === "function" ? falsy() : falsy;
  }

  /**
   * show - Show/hide content with display style
   * @param {boolean} condition - Whether to show the content
   * @param {string} content - Content to show/hide
   */
  function show(condition, content) {
    if (!condition) return "";
    return content;
  }

  /**
   * classes - Dynamic class name helper
   * @param {(object|any[]|string)[]} input - Class definitions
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

  /**
   * style - Dynamic inline style helper
   * @param {object} styleObj - Style object with camelCase properties
   * @returns {string} - Inline style string
   */
  function style(styleObj) {
    if (!styleObj || typeof styleObj !== "object") {
      return "";
    }

    const cssProperties = Object.keys(styleObj)
      .map((key) => {
        const value = styleObj[key];
        if (value === null || value === undefined) return "";

        // Convert camelCase to kebab-case
        const cssKey = key.replace(/([A-Z])/g, "-$1").toLowerCase();

        // Add 'px' to numeric values for certain properties
        const numericProperties = [
          "width",
          "height",
          "top",
          "left",
          "right",
          "bottom",
          "margin",
          "padding",
          "font-size",
          "border-width",
          "border-radius",
        ];
        const needsPx = numericProperties.some((prop) => cssKey.includes(prop));
        const cssValue =
          typeof value === "number" && needsPx ? `${value}px` : value;

        return `${cssKey}: ${cssValue}`;
      })
      .filter(Boolean)
      .join("; ");

    return cssProperties;
  }

  /**
   * Create a ref binding for an element
   */
  function ref(refObject) {
    const refId = `flux-ref-${Math.random().toString(36).substr(2, 9)}`;
    flux.pendingRefs.push({ refId, ref: refObject });
    return `data-ref="${refId}"`;
  }

  /**
   * Render a list of items with keys for efficient updates
   * @param {Array} items - Array of items to render
   * @param {Function} keyFn - Function to extract unique key from item
   * @param {Function} renderFn - Function to render each item
   */
  function each(items, keyFn, renderFn) {
    if (!Array.isArray(items)) {
      return "";
    }

    return items
      .map((item, index) => {
        const key = keyFn(item, index);
        return html`<div data-key="${key}">${renderFn(item, index)}</div>`;
      })
      .join("");
  }

  /**
   * Router - Client-side routing system
   */
  class Router {
    constructor() {
      this.routes = [];
      this.currentRoute = null;
      this.listeners = [];
      this.params = {};

      this.useHashRouting = window.location.protocol === "file:";

      // Listen to browser navigation
      if (this.useHashRouting) {
        window.addEventListener("hashchange", () => this.handleRouteChange());
      } else {
        window.addEventListener("popstate", () => this.handleRouteChange());
      }
    }

    /**
     * Add a route
     */
    addRoute(path, component) {
      this.routes.push({ path, component, regex: this.pathToRegex(path) });
    }

    /**
     * Convert path pattern to regex
     */
    pathToRegex(path) {
      const paramNames = [];
      const regexPattern = path
        .replace(/\//g, "\\/")
        .replace(/:(\w+)/g, (_, paramName) => {
          paramNames.push(paramName);
          return "([^\\/]+)";
        });

      return { regex: new RegExp(`^${regexPattern}$`), paramNames };
    }

    /**
     * Match current path to routes
     */
    matchRoute(path) {
      for (const route of this.routes) {
        const match = path.match(route.regex.regex);
        if (match) {
          const params = {};
          route.regex.paramNames.forEach((name, index) => {
            params[name] = match[index + 1];
          });
          return { route, params };
        }
      }
      return null;
    }

    /**
     * Navigate to a path
     */
    navigate(path) {
      if (this.useHashRouting) {
        window.location.hash = path;
      } else {
        window.history.pushState({}, "", path);
        this.handleRouteChange();
      }
    }

    /**
     * Handle route changes
     */
    handleRouteChange() {
      const path = this.useHashRouting
        ? window.location.hash.slice(1) || "/"
        : window.location.pathname;

      const match = this.matchRoute(path);

      if (match) {
        this.currentRoute = match.route;
        this.params = match.params;
      } else {
        this.currentRoute = null;
        this.params = {};
      }

      // Notify listeners
      this.listeners.forEach((listener) => listener());
    }

    /**
     * Subscribe to route changes
     */
    subscribe(listener) {
      this.listeners.push(listener);
      return () => {
        this.listeners = this.listeners.filter((l) => l !== listener);
      };
    }

    /**
     * Get current route info
     */
    getCurrentRoute() {
      const path = this.useHashRouting
        ? window.location.hash.slice(1) || "/"
        : window.location.pathname;

      return {
        path,
        params: this.params,
        route: this.currentRoute,
      };
    }
  }

  // Global router instance
  const router = new Router();

  /**
   * createRouter - Define routes for the application
   */
  function createRouter(routes) {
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

    useEffect(() => {
      if (!instance) return;

      const unsubscribe = router.subscribe(() => {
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

      return unsubscribe;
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
      router.navigate(to);
    };

    return html`
      <a href="${to}" ${on("click", handleClick)} class="${className}">
        ${children}
      </a>
    `;
  }

  /**
   * navigate - Programmatic navigation
   */
  function navigate(path) {
    router.navigate(path);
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
   * @param {string} children - Content to render
   * @param {string|HTMLElement} target - Target element or selector
   */
  function createPortal(children, target) {
    const targetElement =
      typeof target === "string" ? document.querySelector(target) : target;

    if (!targetElement) {
      console.error(`Portal target not found: ${target}`);
      return "";
    }

    const instance = flux.currentComponent;
    const componentId = instance ? instance.hookIndex++ : Math.random();
    const portalId = `flux-portal-${componentId}`;

    const capturedHandlers = { ...flux.eventHandlers };

    if (!children || children.trim() === "") {
      setTimeout(() => {
        const portalContainer = targetElement.querySelector(
          `[data-portal-id="${portalId}"]`,
        );
        if (portalContainer) {
          portalContainer.remove();
        }
      }, 0);
      return "";
    }

    // Schedule portal rendering after current render completes
    setTimeout(() => {
      let portalContainer = targetElement.querySelector(
        `[data-portal-id="${portalId}"]`,
      );

      if (!portalContainer) {
        portalContainer = document.createElement("div");
        portalContainer.setAttribute("data-portal-id", portalId);
        targetElement.appendChild(portalContainer);
      }

      const savedHandlers = flux.eventHandlers;
      flux.eventHandlers = capturedHandlers;

      flux.updateDOM(portalContainer, children);

      flux.eventHandlers = savedHandlers;
    }, 0);

    // Return a marker element
    return html`<div
      data-portal-marker="${portalId}"
      style="display: none;"
    ></div>`;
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

  return {
    html,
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
});
