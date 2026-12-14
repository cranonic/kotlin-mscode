// types/core/globals.d.ts

declare module '@mscode/api' {
  /**
   * Represents a resource handle that releases listeners, UI items, or registrations when disposed.
   */
  export interface Disposable {
    dispose(): unknown;
  }

  export interface ExtensionIconThemeContribution {
    id: string;
    label: string;
    path: string;
  }

  export interface ExtensionColorThemeContribution {
    id?: string;
    label: string;
    uiTheme?: 'vs' | 'vs-dark' | 'hc-black' | 'hc-light';
    path: string;
  }

  export interface ExtensionSnippetContribution {
    language: string;
    path: string;
  }

  export interface ExtensionCommandContribution {
    id: string;
    title: string;
    category?: string;
    icon?: string;
  }

  export interface ExtensionKeybindingContribution {
    command: string;
    key: string;
    mac?: string;
    when?: string;
  }

  export interface ExtensionLocalizationTranslation {
    id: string;
    path: string;
  }

  export interface ExtensionLocalizationContribution {
    languageId: string;
    languageName?: string;
    localizedLanguageName?: string;
    translations: ExtensionLocalizationTranslation[];
  }

  export interface ExtensionContributions {
    commands?: ExtensionCommandContribution[] | string;
    configuration?: Record<string, ConfigurationProperty> | IConfigurationSection | string;
    themes?: ExtensionColorThemeContribution[];
    iconThemes?: ExtensionIconThemeContribution[];
    productIconThemes?: ExtensionIconThemeContribution[];
    snippets?: ExtensionSnippetContribution[];
    keybindings?: ExtensionKeybindingContribution[] | string;
    menus?: Record<string, unknown[]> | string;
    activityBar?: Array<Record<string, unknown>> | string;
    localizations?: ExtensionLocalizationContribution[];
    [key: string]: unknown;
  }

  export interface ExtensionManifest {
    id: string;
    name: string;
    publisher?: string;
    version: string;
    description?: string;
    category?: string;
    tags?: string[];
    icon?: string | { light?: string; dark?: string; default?: string };
    iconColor?: string;
    iconLetter?: string;
    source?: string;
    main?: string;
    l10n?: string;
    readme?: string;
    changelog?: string;
    license?: string;
    activates?: string[];
    files?: string[];
    contributes?: ExtensionContributions;
    [key: string]: unknown;
  }

  export interface ExtensionMetadata {
    id: string;
    extensionPath: string;
    manifestJSON: ExtensionManifest;
    isActive: boolean;
  }

  /**
   * Execution context passed to an extension's `activate(context)` lifecycle hook.
   */
  export interface ExtensionContext {
    /**
     * Disposables automatically cleaned up when the extension is deactivated.
     */
    subscriptions: Disposable[];
    /**
     * Unique identifier of the running extension.
     */
    extensionId: string;
    /**
     * Absolute storage or linked directory path of the extension.
     */
    extensionPath: string;
    /**
     * Runtime metadata and parsed manifest for this extension.
     */
    extension: ExtensionMetadata;
  }

  /**
   * Complete typed surface of the Mono Studio Extension Runtime API (`mscode` / `@mscode/api`).
   * Covers all 20 runtime modules exposed by `createMSCodeAPI()`.
   */
  export interface MSCodeAPI {
    readonly app: typeof app;
    readonly lsp: typeof lsp;
    readonly commands: typeof commands;
    readonly workspace: typeof workspace;
    readonly tasks: typeof tasks;
    readonly terminalSwitch: typeof terminalSwitch;
    readonly termis: typeof termis;
    readonly window: typeof window;
    readonly themes: typeof themes;
    readonly languages: typeof languages;
    readonly menus: typeof menus;
    readonly search: typeof search;
    readonly mediaPlayer: typeof mediaPlayer;
    readonly ui: typeof ui;
    readonly authentication: typeof authentication;
    readonly git: typeof git;
    readonly extensions: typeof extensions;
    readonly fs: FileSystemAPI;
    readonly analytics: typeof analytics;
    readonly l10n: typeof l10n;
  }

  const mscodeDefault: MSCodeAPI;
  export default mscodeDefault;
}