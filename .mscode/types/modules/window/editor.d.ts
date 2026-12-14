// types/modules/window/editor.d.ts

declare module '@mscode/api' {
  export interface Position {
    /** Zero-based line index. */
    line: number;
    /** Zero-based character offset. */
    character: number;
  }

  export interface Range {
    start: Position;
    end: Position;
  }

  export interface MonoRange {
    startLineNumber: number;
    startColumn: number;
    endLineNumber: number;
    endColumn: number;
  }

  export interface Selection extends Range {
    anchor: Position;
    active: Position;
    isEmpty: boolean;
    startLineNumber: number;
    startColumn: number;
    endLineNumber: number;
    endColumn: number;
  }

  export interface TextLine {
    readonly lineNumber: number;
    readonly text: string;
    readonly range: Range;
    readonly firstNonWhitespaceCharacterIndex: number;
    readonly isEmptyOrWhitespace: boolean;
  }

  export interface TextDocument {
    readonly uri: string;
    readonly fsPath: string;
    readonly fileName: string;
    readonly languageId: string;
    readonly version: number;
    readonly isDirty: boolean;
    /** 1 = LF (`\n`), 2 = CRLF (`\r\n`). */
    readonly eol: 1 | 2;
    readonly lineCount: number;

    lineAt(lineOrPosition: number | { line: number }): TextLine;
    offsetAt(position: { line?: number; character?: number; lineNumber?: number; column?: number }): number;
    positionAt(offset: number): Position;
    getText(range?: Range | MonoRange): string;
  }

  export interface TextEditorOptions {
    tabSize: number;
    insertSpaces: boolean;
  }

  export interface TextEditorEdit {
    insert(line: number, column: number, text: string): void;
    insert(position: Position, text: string): void;
    replace(startLine: number, startCol: number, endLine: number, endCol: number, text: string): void;
    replace(range: Range | MonoRange, text: string): void;
    delete(range: Range | MonoRange): void;
  }

  export interface TextEditor {
    readonly document: TextDocument;
    readonly selection: Selection;
    readonly selections: Selection[];
    readonly cursor: { line: number; column: number };
    readonly options: TextEditorOptions;
    edit(callback: (editBuilder: TextEditorEdit) => void): Promise<boolean>;
    readonly _rawMonacoEditor: unknown;
  }

  export namespace window {
    /** The currently active text editor, or `undefined` if no code editor tab is active. */
    export const activeTextEditor: TextEditor | undefined;

    /** Fires whenever the active text editor changes. */
    export function onDidChangeActiveTextEditor(
      handler: (editor: TextEditor | undefined) => void,
    ): Disposable;
  }
}