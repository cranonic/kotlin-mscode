// types/modules/window/previewer.d.ts

declare module '@mscode/api' {
  export interface CustomPreviewerProps {
    tabId: string;
    filePath: string;
  }

  export interface RegisterPreviewerOptions {
    /** Unique id — automatically namespaced with extension id if not already qualified. */
    id: string;
    /** Human-readable previewer display name. */
    name: string;
    /** File extensions including dot, e.g. ['.mp3', '.mp4', '.pdf']. */
    extensions: string[];
    /** React component receiving `{ tabId, filePath }`. */
    component: import('react').FC<CustomPreviewerProps>;
    /** Higher wins when multiple previewers claim the same extension. Default 50. */
    priority?: number;
  }

  export interface PreviewerContribution {
    id: string;
    name: string;
    extensions: string[];
    component: import('react').FC<CustomPreviewerProps>;
    priority: number;
    extensionId: string;
  }

  export namespace window {
    export function registerPreviewer(options: RegisterPreviewerOptions): Disposable;
    export function listPreviewers(): PreviewerContribution[];
  }
}
