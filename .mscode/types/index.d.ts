// types/index.d.ts
// Complete strict TypeScript definitions for all 20 Mono Studio (MS Code) Extension API modules.

/// <reference path="./core/globals.d.ts" />

// ─── Window Sub-modules ───
/// <reference path="./modules/window/activityBar.d.ts" />
/// <reference path="./modules/window/browser.d.ts" />
/// <reference path="./modules/window/editor.d.ts" />
/// <reference path="./modules/window/fileDecorations.d.ts" />
/// <reference path="./modules/window/filePicker.d.ts" />
/// <reference path="./modules/window/modal.d.ts" />
/// <reference path="./modules/window/notification.d.ts" />
/// <reference path="./modules/window/output.d.ts" />
/// <reference path="./modules/window/previewer.d.ts" />
/// <reference path="./modules/window/quickPick.d.ts" />
/// <reference path="./modules/window/sidebar.d.ts" />
/// <reference path="./modules/window/statusBar.d.ts" />
/// <reference path="./modules/window/tab.d.ts" />
/// <reference path="./modules/window/terminal.d.ts" />
/// <reference path="./modules/window/toast.d.ts" />
/// <reference path="./modules/window/treeView.d.ts" />

// ─── Workspace Sub-modules ───
/// <reference path="./modules/workspace/configuration.d.ts" />
/// <reference path="./modules/workspace/workspace.d.ts" />
/// <reference path="./modules/workspace/recent.d.ts" />

// ─── Languages Sub-modules ───
/// <reference path="./modules/languages/diagnostics.d.ts" />
/// <reference path="./modules/languages/formatter.d.ts" />
/// <reference path="./modules/languages/snippets.d.ts" />
/// <reference path="./modules/languages/symbols.d.ts" />

// ─── Core Extension Modules ───
/// <reference path="./modules/app/app.d.ts" />
/// <reference path="./modules/lsp/lsp.d.ts" />
/// <reference path="./modules/commands/commands.d.ts" />
/// <reference path="./modules/tasks/tasks.d.ts" />
/// <reference path="./modules/terminalSwitch/terminalSwitch.d.ts" />
/// <reference path="./modules/termis/termis.d.ts" />
/// <reference path="./modules/themes/themes.d.ts" />
/// <reference path="./modules/menus/menus.d.ts" />
/// <reference path="./modules/search/search.d.ts" />
/// <reference path="./modules/mediaPlayer/mediaPlayer.d.ts" />
/// <reference path="./modules/ui/ui.d.ts" />
/// <reference path="./modules/authentication/authentication.d.ts" />
/// <reference path="./modules/git/git.d.ts" />
/// <reference path="./modules/extensions/extensions.d.ts" />
/// <reference path="./modules/fs/filesystem.d.ts" />
/// <reference path="./modules/analytics/analytics.d.ts" />
/// <reference path="./modules/l10n/l10n.d.ts" />

declare module 'mscode' {
  export * from '@mscode/api';
  export { default } from '@mscode/api';
}

declare const mscode: import('@mscode/api').MSCodeAPI;