// cal-heatmap ships its types at ./src/index.d.ts but doesn't expose them
// through its package.json `exports` map, so TypeScript can't resolve them.
// Pulling the d.ts directly via a path mapping drags in the whole source tree
// (with untyped lodash-es subpath imports). A minimal local shim covering the
// surface we actually call is the path of least resistance.
declare module 'cal-heatmap' {
  type DeepPartial<T> = T extends object
    ? { [K in keyof T]?: DeepPartial<T[K]> }
    : T;
  export default class CalHeatmap {
    constructor();
    paint(options?: DeepPartial<unknown>, plugins?: unknown): Promise<unknown>;
    fill(dataSource?: unknown): Promise<unknown>;
    destroy(): Promise<unknown>;
    on(name: string, fn: () => unknown): void;
  }
}

declare module 'cal-heatmap/plugins/Tooltip' {
  export default class Tooltip {}
}
