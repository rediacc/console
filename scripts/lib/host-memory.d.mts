// Types for host-memory.mjs, which the vitest configs and the ci runner import (a declaration file, so each tsconfig that includes a vitest config type-checks the import without compiling the module under its own settings).
type Read = (path: string) => string;

export declare const WORKER_MB: number;
export declare const POOL_MEMORY_SHARE: number;
export declare function parseMemAvailableMb(meminfo: string): number | undefined;
export declare function memAvailableMb(read?: Read): number;
export declare function cgroupHeadroomMb(read?: Read): number | undefined;
export declare function memoryBudgetMb(read?: Read): number;
export declare function workerCap(opts: { cores: number; memMb: number; workerMb?: number }): number;
export declare function vitestMaxWorkers(env?: Record<string, string | undefined>): number;
