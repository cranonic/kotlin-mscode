// types/modules/keybindings/keybindings.d.ts

declare module '@mscode/api' {
  export interface ExtensionKeybindingInput {
    /** Shortcut combination string (e.g. `'ctrl+shift+r'`, `'alt+k ctrl+r'`). */
    key: string;
    /** Target command identifier to invoke when triggered. */
    command: string;
    /** Optional Context Key condition expression (e.g. `'editorTextFocus'`). */
    when?: string;
    /** Optional arguments forwarded to the command handler. */
    args?: unknown;
  }

  /**
   * Central keybinding registration API.
   * Bindings registered here appear in the Keyboard Shortcuts editor where users
   * can inspect, rebind, disable, or reset them.
   */
  export namespace keybindings {
    /**
     * Registers a dynamic keyboard shortcut owned by this extension.
     */
    export function registerKeybinding(binding: ExtensionKeybindingInput): Disposable;

    /**
     * Removes all dynamic keybindings previously registered by this extension.
     */
    export function removeExtensionKeybindings(): void;
  }
}
