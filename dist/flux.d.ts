// Type definitions for Flux
// Project: https://github.com/Ibrahimkhan799/flux-framework
// Definitions by: Muhammad Ibrahim Tariq

// -----------------------------
// Markup
// -----------------------------

/**
 * Trusted markup returned by `html`, `raw`, `on`, `ref`, `each` and the other
 * helpers. Interpolating it into `html` inserts it as HTML; any other value is
 * escaped.
 */
export interface SafeHTML {
  readonly value: string;
  toString(): string;
}

/** Anything that can be interpolated into `html`. */
export type Renderable =
  | SafeHTML
  | string
  | number
  | bigint
  | boolean
  | null
  | undefined
  | Renderable[];

export type Component<Props = any> = (props: Props) => Renderable;

/** Tagged template for markup. Interpolated values are HTML-escaped. */
export function html(
  strings: TemplateStringsArray,
  ...values: Renderable[]
): SafeHTML;

/** Mark a string as trusted HTML. Never pass user input to this. */
export function raw(markup: string | null | undefined): SafeHTML;

// -----------------------------
// Mounting
// -----------------------------

export interface ComponentInstance {
  component: () => Renderable;
  container: Element;
  mounted: boolean;
}

export function mount(
  component: () => Renderable,
  container: string | Element,
): ComponentInstance;

export function createComponent<T extends (...args: any[]) => Renderable>(
  fn: T,
): T;

// -----------------------------
// Hooks
// -----------------------------

export function useState<T>(
  initial: T | (() => T),
): [T, (value: T | ((prev: T) => T)) => void];

export function useReducer<S, A>(
  reducer: (state: S, action: A) => S,
  initial: S,
): [S, (action: A) => void];

export function useEffect(
  effect: () => void | (() => void),
  deps?: readonly unknown[],
): void;

export function useMemo<T>(factory: () => T, deps?: readonly unknown[]): T;

export interface Ref<T> {
  current: T | null;
}
export function useRef<T = Element>(initial?: T | null): Ref<T>;

// -----------------------------
// Context
// -----------------------------

export interface Context<T> {
  readonly id: symbol;
  Provider(props: {
    value: T;
    children: (() => Renderable) | Renderable;
  }): Renderable;
}

export function createContext<T>(defaultValue: T): Context<T>;
export function useContext<T>(context: Context<T>): T;

// -----------------------------
// Lists & Conditionals
// -----------------------------

/**
 * Render a list. The key is set as `data-key` on each item's root element and
 * used to match items between renders.
 */
export function each<T>(
  items: readonly T[],
  keyFn: (item: T, index: number) => string | number,
  renderFn: (item: T, index: number) => Renderable,
): SafeHTML;

export function when<A extends Renderable, B extends Renderable = "">(
  condition: unknown,
  truthy: A | (() => A),
  falsy?: B | (() => B),
): A | B;

export function show<A extends Renderable>(condition: unknown, content: A): A | "";

// -----------------------------
// Utilities
// -----------------------------

/** Event handler attribute: `<button ${on("click", fn)}>`. */
export function on<E extends Event = Event>(
  event: string,
  handler: (this: Element, event: E) => void,
): SafeHTML;

export type ClassValue =
  | string
  | false
  | null
  | undefined
  | 0
  | Record<string, unknown>
  | ClassValue[];

export function classes(...inputs: ClassValue[]): string;

/** Inline style string; use as `style="${style({ width: 100 })}"`. */
export function style(
  styles: Record<string, string | number | null | undefined | false>,
): string;

/** Ref attribute: `<input ${ref(inputRef)}>`. */
export function ref<T extends Element>(refObj: Ref<T>): SafeHTML;

// -----------------------------
// Router
// -----------------------------

export interface Route {
  path: string;
  component: Component<any>;
}

export interface RouteInfo {
  path: string;
  /** Same as `path`. */
  pathname: string;
  params: Record<string, string>;
  query: Record<string, string>;
  route: (Route & { regex: unknown }) | null;
}

export interface Router {
  navigate(path: string): void;
  subscribe(listener: () => void): () => void;
  getCurrentRoute(): RouteInfo;
}

export function createRouter(routes: Route[]): Router;
export function useRoute(): RouteInfo;
export function Link(props: {
  to: string;
  className?: string;
  children?: (() => Renderable) | Renderable;
}): SafeHTML;
export function navigate(path: string): void;

// -----------------------------
// Portals
// -----------------------------

export function createPortal(
  content: Renderable,
  target: string | Element,
): SafeHTML;

// -----------------------------
// Error Boundaries
// -----------------------------

export function createErrorBoundary(
  fallback: ((error: unknown) => Renderable) | Renderable,
): (props: { children: (() => Renderable) | Renderable }) => Renderable;

// Global `Flux` when loaded with a <script> tag (dist/flux.js).
export as namespace Flux;
