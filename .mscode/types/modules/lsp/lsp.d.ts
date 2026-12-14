// types/modules/lsp/lsp.d.ts

declare module '@mscode/api' {
  export interface LspServerConfig {
    /** Package names for native (Termux $PREFIX / pkg). */
    packages: string[];
    /** Optional Alpine/apk package names when terminal backend is proot. */
    prootPackages?: string[];
    /** Optional shell commands after packages are installed (e.g. 'npm install -g pyright'). */
    postInstall?: string[];
    /** Shell command to check if the server is already installed. Must return exit code 0. */
    checkCmd: string;
    /** Shell command that boots the LSP server process using stdio. */
    serverCmd: string;
    /** Optional built-in Web Worker LSP identifier (e.g. 'typescript'). */
    workerId?: string;
    /** Optional setting key controlling 'web-worker' vs 'terminal' mode. */
    serverModeSetting?: string;
    /** Default transport mode when setting is unset. */
    defaultMode?: 'web-worker' | 'terminal';
    /** Optional: prompt user via notification before auto-installing external server tools. */
    installPrompt?: {
      title: string;
      message: string;
      confirmLabel?: string;
      cancelLabel?: string;
      progressTitle?: string;
    };
    /** Optional: map workspace settings to LSP initialization/feature options. */
    resolveOptions?: (settings: Record<string, unknown>) => Record<string, unknown>;
  }

  export namespace lsp {
    export function registerServer(languages: string[], config: LspServerConfig): Disposable;
    export function unregisterServer(languages: string[]): void;
    export function startServer(language: string): Promise<number | null>;
    export function stopServer(language?: string): void;
  }
}