// types/modules/workspace/configuration.d.ts

declare module '@mscode/api' {
  export type SettingType =
    | 'string'
    | 'number'
    | 'boolean'
    | 'select'
    | 'textarea'
    | 'object'
    | 'array'
    | 'null';

  export type SettingsScope = 'user' | 'workspace';

  export type ConfigurationScope =
    | string
    | {
        languageId?: string;
        uri?: string | { fsPath?: string; path?: string; toString?: () => string };
      }
    | undefined
    | null;

  export interface SettingOption {
    value: string;
    label: string;
    description?: string;
    markdownDescription?: string;
  }

  export interface ConfigurationProperty {
    type: SettingType;
    default?: unknown;
    defaultValue?: unknown;
    title?: string;
    description?: string;
    markdownDescription?: string;
    category?: string;
    subCategory?: string;
    tags?: string[];
    options?: SettingOption[];
    enum?: Array<string | number | boolean | null>;
    enumDescriptions?: string[];
    enumItemLabels?: string[];
    minimum?: number;
    maximum?: number;
    pattern?: string;
    patternErrorMessage?: string;
    order?: number;
  }

  export interface IConfigurationSection {
    id: string;
    title: string;
    order?: number;
    properties: Record<string, ConfigurationProperty>;
  }

  export interface ConfigurationInspectResult<T = unknown> {
    key: string;
    defaultValue: T | undefined;
    globalValue: T | undefined;
    workspaceValue: T | undefined;
    globalLanguageValue: T | undefined;
    workspaceLanguageValue: T | undefined;
  }

  export interface ConfigurationChangeEvent {
    changedKeys?: string[];
    affectsConfiguration(section: string, scope?: ConfigurationScope): boolean;
  }

  export interface WorkspaceConfiguration {
    get<T = unknown>(key: string): T | undefined;
    get<T>(key: string, defaultValue: T): T;
    has(key: string): boolean;
    inspect<T = unknown>(key: string): ConfigurationInspectResult<T>;
    update(
      key: string,
      value: unknown,
      configurationTarget?: boolean | number | SettingsScope,
      overrideInLanguage?: boolean,
    ): Promise<void>;
  }

  export namespace workspace {
    export function getConfiguration(
      section?: string,
      scope?: ConfigurationScope,
    ): WorkspaceConfiguration;

    export function registerConfiguration(schema: IConfigurationSection): Disposable;

    export function onDidChangeConfiguration(
      listener: (e: ConfigurationChangeEvent) => void,
    ): Disposable;
  }
}