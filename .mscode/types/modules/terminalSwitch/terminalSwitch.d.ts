// types/modules/terminalSwitch/terminalSwitch.d.ts

declare module '@mscode/api' {
  export type TerminalBackend = 'native' | 'proot';

  export interface SwitchOptions {
    preferred?: TerminalBackend;
    fallbackOnError?: boolean;
    confirm?: boolean;
    message?: string;
    title?: string;
    forceExclusive?: boolean;
  }

  export interface SwitchResult {
    backend: TerminalBackend;
    switched: boolean;
    setupStarted?: boolean;
  }

  export interface DualBackendOptions {
    backends?: TerminalBackend[];
    preferred?: TerminalBackend;
    remembered?: TerminalBackend | null;
    confirm?: boolean;
    title?: string;
    softMessage?: string;
    hardMessage?: string;
  }

  export interface DualResolveResult {
    backend: TerminalBackend;
    cancelled?: boolean;
    stayedOnCurrent?: boolean;
    switched?: boolean;
  }

  export interface RunOnBackendOptions extends SwitchOptions {
    cwd?: string;
    onData?: (data: string) => void;
    backends?: TerminalBackend[];
  }

  /**
   * Dual terminal backend resolution (Android native Termux vs. Linux Alpine proot).
   */
  export namespace terminalSwitch {
    export function requestBackend(options?: SwitchOptions): Promise<SwitchResult>;
    export function resolveBackend(options?: DualBackendOptions): Promise<DualResolveResult>;
    export function run(
      command: string,
      options?: RunOnBackendOptions,
    ): Promise<{ exitCode: number; backend: TerminalBackend }>;
    export function getDefaultBackend(): TerminalBackend;
  }
}
