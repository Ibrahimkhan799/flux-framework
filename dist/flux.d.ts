// flux-framework.d.ts
// Type definitions for Flux Framework
// Project: https://github.com/Ibrahimkhan799/flux
// Definitions by: Muhammad Ibrahim Tariq

declare namespace Flux {
  // -----------------------------
  // Core API
  // -----------------------------
  type Component<Props = any> = (props?: Props) => HTMLElement | string | null;

  type HTMLResult = HTMLElement | string | null;

  function html(
    strings: TemplateStringsArray,
    ...values: any[]
  ): HTMLElement | string;

  function mount<T>(
    component: Component<T>,
    container: string | HTMLElement,
  ): void;

  // -----------------------------
  // Hooks
  // -----------------------------
  function useState<T>(
    initial: T | (() => T),
  ): [T, (v: T | ((prev: T) => T)) => void];

  function useReducer<S, A>(
    reducer: (state: S, action: A) => S,
    initial: S,
  ): [S, (action: A) => void];

  function useEffect(effect: () => void | (() => void), deps?: any[]): void;

  function useMemo<T>(factory: () => T, deps?: any[]): T;

  interface Ref<T> {
    current: T | null;
  }
  function useRef<T>(initial: T | null): Ref<T>;

  // -----------------------------
  // Context API
  // -----------------------------
  interface Context<T> {
    Provider(props: {
      value: T;
      children: Component | HTMLElement | string;
    }): HTMLElement;
    _currentValue: T;
  }

  function createContext<T>(defaultValue: T): Context<T>;
  function useContext<T>(ctx: Context<T>): T;

  // -----------------------------
  // Lists & Conditionals
  // -----------------------------
  function each<T>(
    items: T[],
    keyFn: (item: T, index: number) => any,
    renderFn: (item: T, index: number) => HTMLResult,
  ): HTMLResult[];

  function when(
    condition: boolean,
    thenTemplate: HTMLResult,
    elseTemplate?: HTMLResult,
  ): HTMLResult;

  function show(condition: any, template: HTMLResult): HTMLResult;

  // -----------------------------
  // Utilities
  // -----------------------------
  function on(
    event: string,
    handler: (event: Event) => void,
  ): { __flux_on: true; event: string; handler: (event: Event) => void };

  function classes(...names: (string | false | null | undefined)[]): string;

  function style(styles: Record<string, string | number>): {
    __flux_style: true;
    style: Record<string, string | number>;
  };

  function ref<T extends HTMLElement>(
    refObj: Ref<T>,
  ): {
    __flux_ref: true;
    ref: Ref<T>;
  };

  // -----------------------------
  // Router
  // -----------------------------
  interface Route {
    path: string;
    component: Component<any>;
  }

  interface RouteInfo {
    pathname: string;
    params: Record<string, string>;
    query: Record<string, string>;
  }

  function createRouter(routes: Route[]): void;
  function useRoute(): RouteInfo;
  function Link(props: {
    to: string;
    className?: string;
    children?: string | HTMLElement | Component;
  }): HTMLResult;
  function navigate(path: string): void;

  // -----------------------------
  // Portals
  // -----------------------------
  function createPortal(content: HTMLResult, target: HTMLElement): HTMLElement;

  // -----------------------------
  // Error Boundaries
  // -----------------------------
  function createErrorBoundary(
    fallback: (error: Error) => HTMLResult,
  ): (props: { children: Component }) => HTMLElement;
}

// -----------------------------
// Global Export (Browser)
// -----------------------------
declare const Flux: typeof Flux;

// -----------------------------
// Module Export (ESM / CommonJS)
// -----------------------------
export = Flux;
export as namespace Flux;
