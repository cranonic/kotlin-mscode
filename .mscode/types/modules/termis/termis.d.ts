// types/modules/termis/termis.d.ts

declare module '@mscode/api' {
  export type TermisView = 'terminal' | 'output' | 'problems';
  export type TermisLocation = 'tab' | 'bottom-floating' | 'bottom-bar' | 'top-bar' | 'right-panel';

  export namespace termis {
    export const isVisible: boolean;
    export const activeView: TermisView;
    export const location: TermisLocation;
    export const isMinimized: boolean;

    export function openPanel(view?: TermisView, options?: { location?: TermisLocation | 'auto' }): void;
    export function openInTab(view?: TermisView): void;
    export function openInBottomFloating(view?: TermisView): void;
    export function openInBottomBar(view?: TermisView): void;
    export function openInTopBar(view?: TermisView): void;
    export function openInRightPanel(view?: TermisView): void;
    export function toggleBottomBar(view?: TermisView): void;
    export function minimizePanel(): void;
    export function restorePanel(view?: TermisView): void;
    export function setBottomHeight(height: number): void;
    export function setRightWidth(width: number): void;
    export function closePanel(): void;
    export function setActiveView(view: TermisView, options?: { location?: TermisLocation | 'auto' }): void;

    export function onDidOpenTermisPanel(handler: () => void): Disposable;
    export function onDidCloseTermisPanel(handler: () => void): Disposable;
    export function onDidChangeTermisActiveView(handler: (view: TermisView) => void): Disposable;
  }
}