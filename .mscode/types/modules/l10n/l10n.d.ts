// types/modules/l10n/l10n.d.ts

declare module '@mscode/api' {
  export interface ExtensionL10nObjectDescriptor {
    message: string;
    args?: unknown[] | Record<string, unknown>;
    comment?: string | string[];
  }

  export interface ExtensionL10nKeyDescriptor {
    key: string;
    message: string;
    comment?: string | string[];
  }

  export type ExtensionL10nMessage =
    | string
    | ExtensionL10nKeyDescriptor
    | ExtensionL10nObjectDescriptor;

  /**
   * Extension code localization (`l10n/bundle.l10n*.json`).
   * Exposes `t()`, live `locale`, and `onDidChangeLocale`.
   */
  export namespace l10n {
    /** Currently active IDE locale tag (e.g. 'en', 'bn-BD', 'es'). */
    export const locale: string;

    /**
     * Resolves and formats a localized message from the extension's `l10n/` bundle
     * or an installed language pack.
     */
    export function t(message: ExtensionL10nMessage, ...args: unknown[]): string;

    /**
     * Fires whenever the user changes the active display language.
     */
    export function onDidChangeLocale(listener: (locale: string) => void): Disposable;
  }
}
