// types/modules/window/browser.d.ts

declare module '@mscode/api' {
  export interface BrowserDeviceModeOptions {
    enabled?: boolean;
    presetId?: string;
    width?: number;
    height?: number;
    dpr?: number;
    userAgent?: string;
    rotated?: boolean;
  }

  export interface BrowserOpenOptions {
    url: string;
    title?: string;
    location?: 'tab' | 'split' | 'split-right' | 'split-bottom' | 'overlay' | 'external';
    reuse?: boolean | 'sameOrigin' | 'sameExtension' | 'never';
    deviceMode?: BrowserDeviceModeOptions | string;
    zoom?: number;
    focus?: boolean;
    id?: string;
    sourceFilePath?: string;
  }

  export interface BrowserTabInfo {
    id: string;
    url: string;
    title: string;
    loading: boolean;
    zoom: number;
    createdBy: string;
    sourceFilePath?: string;
  }

  export interface BrowserConsoleEntry {
    id: string;
    level: 'log' | 'info' | 'warn' | 'error';
    args: string[];
    timestamp: number;
    source?: string;
  }

  export interface BrowserHandle {
    readonly id: string;
    readonly url: string;
    readonly title: string;
    reload(): void;
    navigate(url: string): void;
    close(): void;
    focus(): void;
    setOverlay(open: boolean, opacity?: number): void;
    onDidNavigate(listener: (url: string) => void): Disposable;
    onDidChangeTitle(listener: (title: string) => void): Disposable;
    onDidLoad(listener: (url: string) => void): Disposable;
    onDidClose(listener: () => void): Disposable;
    onConsole(listener: (entry: BrowserConsoleEntry) => void): Disposable;
  }

  export interface BrowserHomeWidgetOptions {
    id: string;
    label: string;
    description?: string;
    url?: string;
    command?: string;
    icon?: string;
  }

  export interface BrowserErrorActionOptions {
    id?: string;
    match: string | RegExp;
    label: string;
    command: string;
    args?: unknown[];
  }

  export interface BrowserFileServerProviderOptions {
    id: string;
    priority?: number;
    resolveUrl: (filePath: string, workspacePath: string | null) => Promise<string | null> | string | null;
  }

  export interface BrowserAPI {
    open(input: string | BrowserOpenOptions): Promise<BrowserHandle>;
    openFile(filePath: string, opts?: Partial<BrowserOpenOptions>): Promise<BrowserHandle>;
    list(): BrowserTabInfo[];
    get(id: string): BrowserHandle | undefined;
    close(id: string): void;
    closeAll(opts?: { ownedOnly?: boolean }): void;
    registerHomeWidget(widget: BrowserHomeWidgetOptions): Disposable;
    registerErrorAction(action: BrowserErrorActionOptions): Disposable;
    registerFileServerProvider(provider: BrowserFileServerProviderOptions): Disposable;
    onDidOpen(listener: (tab: BrowserTabInfo) => void): Disposable;
    onDidCloseAny(listener: (id: string) => void): Disposable;
  }

  export namespace window {
    export const browser: BrowserAPI;
  }
}
