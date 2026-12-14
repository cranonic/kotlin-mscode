// types/modules/workspace/workspace.d.ts

declare module '@mscode/api' {
  export interface WorkspaceFolderChange {
    readonly name: string | null;
    readonly path: string | null;
  }

  export interface WorkspaceFolder {
    readonly uri: string;
    readonly name: string;
    readonly index: number;
  }

  export interface WorkspaceTrustRequestOptions {
    reason?: string;
    workspacePath?: string | null;
  }

  export namespace workspace {
    /** Display name of the active workspace, or `undefined` if none is open. */
    export const name: string | undefined;

    /** Absolute path of the active workspace, or `undefined` if none is open. */
    export const workspacePath: string | undefined;

    /** VS Code-compatible workspace folder list. */
    export const workspaceFolders: WorkspaceFolder[] | undefined;

    /** Whether the current workspace is trusted to run local CLI tools / scripts. */
    export const isTrusted: boolean;

    /** Prompt the user to grant Workspace Trust for the active or specified workspace. */
    export function requestWorkspaceTrust(
      options?: WorkspaceTrustRequestOptions,
    ): Promise<boolean>;

    /** Convert a path or URI to a path relative to the active workspace root. */
    export function asRelativePath(
      pathOrUri: string | { fsPath?: string; path?: string },
      includeWorkspaceFolder?: boolean,
    ): string;

    /** Find files inside the active workspace matching a glob pattern. */
    export function findFiles(
      include: string,
      exclude?: string,
      maxResults?: number,
    ): Promise<string[]>;

    /** Open a workspace folder by display name and absolute path. */
    export function openWorkspace(name: string, path: string): void;

    /** Fired when the active workspace folder changes. */
    export function onDidChangeWorkspace(
      handler: (workspace: WorkspaceFolderChange) => void,
    ): Disposable;

    /** Fired when Workspace Trust is granted for a workspace. */
    export function onDidGrantWorkspaceTrust(
      handler: (event: { workspacePath: string }) => void,
    ): Disposable;

    /** Fired when a text document is saved to disk. */
    export function onDidSaveTextDocument(
      handler: (document: { filePath: string }) => void,
    ): Disposable;
  }
}