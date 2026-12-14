// types/modules/languages/formatter.d.ts

declare module '@mscode/api' {
  export interface DocumentFilter {
    language?: string;
    scheme?: string;
    pattern?: string;
  }

  export type DocumentSelector =
    | string
    | DocumentFilter
    | ReadonlyArray<string | DocumentFilter>;

  export interface FormattingOptions {
    /** Size of a tab in spaces. */
    tabSize: number;
    /** Prefer spaces over tabs. */
    insertSpaces: boolean;
  }

  export interface CancellationToken {
    readonly isCancellationRequested: boolean;
    readonly onCancellationRequested: (listener: (e: unknown) => unknown) => Disposable;
  }

  export interface FormatterTextEdit {
    range: MonoRange | Range;
    text?: string;
    newText?: string;
  }

  export type TextEdit = FormatterTextEdit;

  export interface FormatterTextModel {
    readonly uri?: string | { fsPath?: string; path?: string; toString?: () => string };
    readonly fsPath?: string;
    readonly fileName?: string;
    readonly languageId?: string;
    getValue(): string;
    getLanguageId?(): string;
    getLineCount?(): number;
    getLineMaxColumn?(lineNumber: number): number;
  }

  export interface DocumentFormattingEditProvider {
    id?: string;
    extensionId?: string;
    displayName?: string;
    provideDocumentFormattingEdits(
      model: FormatterTextModel,
      options: FormattingOptions,
      token: CancellationToken,
    ): FormatterTextEdit[] | Promise<FormatterTextEdit[] | null | undefined> | null | undefined;
  }

  export interface DocumentRangeFormattingEditProvider {
    id?: string;
    extensionId?: string;
    displayName?: string;
    provideDocumentRangeFormattingEdits(
      model: FormatterTextModel,
      range: MonoRange,
      options: FormattingOptions,
      token: CancellationToken,
    ): FormatterTextEdit[] | Promise<FormatterTextEdit[] | null | undefined> | null | undefined;
  }

  export interface OnTypeFormattingEditProvider {
    id?: string;
    extensionId?: string;
    displayName?: string;
    autoFormatTriggerCharacters?: string[];
    provideOnTypeFormattingEdits(
      model: FormatterTextModel,
      position: { lineNumber: number; column: number },
      ch: string,
      options: FormattingOptions,
      token: CancellationToken,
    ): FormatterTextEdit[] | Promise<FormatterTextEdit[] | null | undefined> | null | undefined;
  }

  export namespace languages {
    export type FormattingOptions = import('@mscode/api').FormattingOptions;
    export type CancellationToken = import('@mscode/api').CancellationToken;
    export type TextEdit = import('@mscode/api').FormatterTextEdit;
    export type DocumentFormattingEditProvider = import('@mscode/api').DocumentFormattingEditProvider;
    export type DocumentRangeFormattingEditProvider =
      import('@mscode/api').DocumentRangeFormattingEditProvider;
    export type OnTypeFormattingEditProvider = import('@mscode/api').OnTypeFormattingEditProvider;

    export function registerDocumentFormattingEditProvider(
      selector: DocumentSelector,
      provider: DocumentFormattingEditProvider,
    ): Disposable;

    export function registerDocumentRangeFormattingEditProvider(
      selector: DocumentSelector,
      provider: DocumentRangeFormattingEditProvider,
    ): Disposable;

    export function registerOnTypeFormattingEditProvider(
      selector: DocumentSelector,
      provider: OnTypeFormattingEditProvider,
      firstTriggerCharacter?: string,
      ...moreTriggerCharacters: string[]
    ): Disposable;
  }
}