import { window, lsp, commands, workspace } from '@mscode/api';
import { KOTLIN_WORKER_CODE } from './workerEntry.js';

const KOTLIN_LANGS = ['kotlin'];
const KLS_RELEASE_URL =
  'https://github.com/fwcd/kotlin-language-server/releases/latest/download/server.zip';
const KLS_DIR = '"${PREFIX:-/usr/local}/share/kotlin-ls"';
const KLS_TAG = 'fwcd-kls-latest-v1';

function resolveJavaShell() {
  return (
    'resolve_java() { ' +
    '  JAVA=""; ' +
    '  if [ -n "$JAVA_HOME" ] && [ -f "$JAVA_HOME/bin/java" ]; then JAVA="$JAVA_HOME/bin/java"; fi; ' +
    '  for c in "$PREFIX/bin/java" /usr/bin/java ' +
    '    /usr/lib/jvm/default-jvm/bin/java ' +
    '    /usr/lib/jvm/java-17-openjdk/bin/java ' +
    '    /usr/lib/jvm/java-21-openjdk/bin/java ' +
    '    "$PREFIX/opt/openjdk/bin/java"; do ' +
    '    [ -z "$JAVA" ] && [ -n "$c" ] && [ -f "$c" ] && JAVA="$c"; ' +
    '  done; ' +
    '  if [ -z "$JAVA" ]; then ' +
    '    for d in "$PREFIX/lib/jvm" /usr/lib/jvm; do ' +
    '      [ -d "$d" ] || continue; ' +
    '      JAVA=$(find "$d" -type f -name java 2>/dev/null | head -1); ' +
    '      [ -n "$JAVA" ] && break; ' +
    '    done; ' +
    '  fi; ' +
    '}; '
  );
}

function buildPostInstall() {
  return [
    '(command -v apk >/dev/null 2>&1 && (apk add --no-cache openjdk17-jdk curl unzip || apk add --no-cache openjdk17 curl unzip)) || (pkg install openjdk-17 curl unzip 2>/dev/null || true)',

    resolveJavaShell() +
      'resolve_java; ' +
      'if [ -z "$JAVA" ] || [ ! -f "$JAVA" ]; then ' +
      '  echo "[Kotlin-ext] ERROR: java binary not found under $PREFIX/lib/jvm"; exit 1; ' +
      'fi; ' +
      'echo "[Kotlin-ext] java=$JAVA"',

    `KDIR=${KLS_DIR}; mkdir -p "$KDIR"; ` +
      `STAMP="$KDIR/.mscode-kls-tag"; ` +
      'HAS_JAR=$(find "$KDIR/server/lib" "$KDIR/lib" -maxdepth 2 -name "*.jar" 2>/dev/null | head -1); ' +
      'NEED=0; ' +
      'if [ -z "$HAS_JAR" ] || [ ! -f "$HAS_JAR" ]; then NEED=1; fi; ' +
      `if [ ! -f "$STAMP" ] || [ "$(cat "$STAMP" 2>/dev/null)" != "${KLS_TAG}" ]; then NEED=1; fi; ` +
      'if [ "$NEED" = "1" ]; then ' +
      '  echo "[Kotlin-ext] downloading kotlin-language-server…"; ' +
      `  echo "[Kotlin-ext] URL=${KLS_RELEASE_URL}"; ` +
      '  rm -rf "$KDIR"; mkdir -p "$KDIR"; ' +
      '  TMP="${TMPDIR:-$PREFIX/tmp}/kotlin-ls-server.zip"; mkdir -p "$(dirname "$TMP")"; ' +
      '  DL_OK=0; ' +
      '  if command -v curl >/dev/null 2>&1; then ' +
      `    curl -fL --retry 3 --retry-delay 2 -o "$TMP" "${KLS_RELEASE_URL}" && DL_OK=1; ` +
      '  elif command -v wget >/dev/null 2>&1; then ' +
      `    wget -O "$TMP" "${KLS_RELEASE_URL}" && DL_OK=1; ` +
      '  else ' +
      '    echo "[Kotlin-ext] ERROR: curl and wget both missing"; exit 1; ' +
      '  fi; ' +
      '  if [ "$DL_OK" != "1" ] || [ ! -s "$TMP" ]; then ' +
      '    echo "[Kotlin-ext] ERROR: download failed"; rm -f "$TMP"; exit 1; ' +
      '  fi; ' +
      '  echo "[Kotlin-ext] extracting $(wc -c < "$TMP") bytes → $KDIR"; ' +
      '  EX_OK=0; ' +
      '  if command -v unzip >/dev/null 2>&1; then ' +
      '    unzip -q -o "$TMP" -d "$KDIR" && EX_OK=1; ' +
      '  elif command -v bb >/dev/null 2>&1; then ' +
      '    bb unzip -q -o "$TMP" -d "$KDIR" && EX_OK=1; ' +
      '  elif command -v jar >/dev/null 2>&1; then ' +
      '    (cd "$KDIR" && jar xf "$TMP") && EX_OK=1; ' +
      '  fi; ' +
      '  rm -f "$TMP"; ' +
      '  if [ "$EX_OK" != "1" ]; then echo "[Kotlin-ext] ERROR: unzip failed"; exit 1; fi; ' +
      `  echo "${KLS_TAG}" > "$STAMP"; ` +
      '  echo "[Kotlin-ext] extracted kotlin-language-server"; ' +
      'else ' +
      '  echo "[Kotlin-ext] kotlin-language-server already present: $HAS_JAR"; ' +
      'fi',

    'PREFIX="${PREFIX:-/usr/local}"; WRAP="$PREFIX/bin/kotlin-ls-mscode"; mkdir -p "$PREFIX/bin"; ' +
      'cat > "$WRAP" << \'EOF\'\n' +
      '#!/bin/sh\n' +
      '# kotlin-ls-mscode — Kotlin Language Server launcher (native bionic + Alpine proot)\n' +
      'if [ -z "$PREFIX" ] || [ ! -d "$PREFIX" ]; then\n' +
      '  if [ -d /usr/local/share/kotlin-ls ]; then PREFIX=/usr/local\n' +
      '  elif [ -d /data/user/0/com.editor.mscode/files/usr ]; then PREFIX=/data/user/0/com.editor.mscode/files/usr\n' +
      '  else PREFIX=/usr/local; fi\n' +
      'fi\n' +
      'KDIR="$PREFIX/share/kotlin-ls"\n' +
      '[ -d "$KDIR" ] || KDIR=/usr/local/share/kotlin-ls\n' +
      'KLIB="$KDIR/server/lib"\n' +
      '[ -d "$KLIB" ] || KLIB="$KDIR/lib"\n' +
      'if [ ! -d "$KLIB" ]; then echo "[kotlin-ls] lib dir missing in $KDIR" >&2; exit 1; fi\n' +
      'KLS_TMP="${TMPDIR:-$PREFIX/tmp}"\n' +
      'mkdir -p "$KLS_TMP" 2>/dev/null || true\n' +
      'export TMPDIR="$KLS_TMP"\n' +
      'export ANDROID_HOME="${ANDROID_HOME:-$PREFIX/share/android-sdk}"\n' +
      'export ANDROID_SDK_ROOT="${ANDROID_SDK_ROOT:-$ANDROID_HOME}"\n' +
      'export GRADLE_USER_HOME="${GRADLE_USER_HOME:-$HOME/.gradle}"\n' +
      'JAVA=""\n' +
      'if [ -n "$JAVA_HOME" ] && [ -f "$JAVA_HOME/bin/java" ]; then JAVA="$JAVA_HOME/bin/java"; fi\n' +
      'for c in "$PREFIX/bin/java" /usr/bin/java /usr/lib/jvm/default-jvm/bin/java /usr/lib/jvm/java-17-openjdk/bin/java /usr/lib/jvm/java-21-openjdk/bin/java; do\n' +
      '  [ -z "$JAVA" ] && [ -f "$c" ] && JAVA="$c"\n' +
      'done\n' +
      'if [ -z "$JAVA" ]; then\n' +
      '  for d in "$PREFIX/lib/jvm" /usr/lib/jvm; do\n' +
      '    [ -d "$d" ] || continue\n' +
      '    JAVA=$(find "$d" -type f -name java 2>/dev/null | head -1)\n' +
      '    [ -n "$JAVA" ] && break\n' +
      '  done\n' +
      'fi\n' +
      'if [ -z "$JAVA" ] || [ ! -f "$JAVA" ]; then echo "[kotlin-ls] java not found" >&2; exit 1; fi\n' +
      'CP=$(find "$KLIB" -name "*.jar" 2>/dev/null | tr \'\\n\' \':\' | sed \'s/:$//\')\n' +
      'if [ -z "$CP" ]; then echo "[kotlin-ls] no jars found in $KLIB" >&2; exit 1; fi\n' +
      'HEAP="${KOTLIN_LS_HEAP:-768}"\n' +
      'VMARGS="${KOTLIN_LS_VMARGS:--XX:+UseParallelGC -Xmx${HEAP}m -Xms64m -Dsun.zip.disableMemoryMapping=true}"\n' +
      'run_kls() {\n' +
      '  _j="$1"; shift\n' +
      '  case "$_j" in /usr/*) exec "$_j" "$@";; esac\n' +
      '  if command -v _mscode_proot >/dev/null 2>&1 && [ -n "$MSCODE_PROOT" ] && [ -f "$MSCODE_PROOT" ]; then\n' +
      '    _mscode_proot "$_j" "$@"; return $?\n' +
      '  fi\n' +
      '  if [ -n "$MSCODE_PROOT" ] && [ -f "$MSCODE_PROOT" ]; then\n' +
      '    unset LD_PRELOAD; export PROOT_IGNORE_MISSING_BINDINGS=1\n' +
      '    exec "$MSCODE_PROOT" --link2symlink --kill-on-exit -L -0 -r / \\\n' +
      '      -b /system -b /data -b /dev -b /proc -b /sys -b /storage -b /sdcard -b /apex \\\n' +
      '      -b "$PREFIX" -b "$PREFIX:/data/data/com.termux/files/usr" \\\n' +
      '      -b "$KLS_TMP:/data/data/com.termux/files/usr/tmp" -b "$KLS_TMP:/tmp" \\\n' +
      '      -w "$PWD" "$_j" "$@"\n' +
      '  fi\n' +
      '  if command -v elf >/dev/null 2>&1; then exec elf "$_j" "$@"; fi\n' +
      '  _L="${MSCODE_LINKER:-/system/bin/linker64}"\n' +
      '  [ -x "$_L" ] || _L=/system/bin/linker\n' +
      '  exec "$_L" "$_j" "$@"\n' +
      '}\n' +
      'echo "[kotlin-ls] java=$JAVA klib=$KLIB tmp=$KLS_TMP" >&2\n' +
      'run_kls "$JAVA" $VMARGS -Djava.io.tmpdir="$KLS_TMP" -Duser.home="${HOME:-$KLS_TMP}" -cp "$CP" org.javacs.kt.MainKt "$@"\n' +
      'EOF\n' +
      'chmod 755 "$WRAP" 2>/dev/null || true; ' +
      'echo "[Kotlin-ext] wrapper=$WRAP"',
  ];
}

export function buildServerConfig() {
  return {
    packages: ['openjdk-17', 'curl', 'unzip'],
    prootPackages: ['openjdk17-jdk', 'curl', 'unzip'],
    postInstall: buildPostInstall(),
    checkCmd:
      '((test -f "$PREFIX/bin/kotlin-ls-mscode" && grep -q "java.io.tmpdir" "$PREFIX/bin/kotlin-ls-mscode") || ' +
      '(test -f /usr/local/bin/kotlin-ls-mscode && grep -q "java.io.tmpdir" /usr/local/bin/kotlin-ls-mscode)) && ' +
      `(test -f ${KLS_DIR}/.mscode-kls-tag || test -f /usr/local/share/kotlin-ls/.mscode-kls-tag) && ` +
      `(test -n "$(find ${KLS_DIR}/server/lib ${KLS_DIR}/lib -maxdepth 2 -name '*.jar' 2>/dev/null | head -1)" ` +
      '|| test -n "$(find /usr/local/share/kotlin-ls/server/lib /usr/local/share/kotlin-ls/lib -maxdepth 2 -name \'*.jar\' 2>/dev/null | head -1)")',
    serverCmd: 'sh "${PREFIX:-/usr/local}/bin/kotlin-ls-mscode"',
    workerCode: KOTLIN_WORKER_CODE,
    serverModeSetting: 'kotlin.server.mode',
    defaultMode: 'terminal',
    resolveOptions: (settings) => {
      const s = settings || {};
      const enabled = s['lsp.kotlin.enabled'] !== false;
      const diagEnable = s['kotlin.diagnostics.enable'] !== false;
      const unusedWarn = s['kotlin.diagnostics.unused'] !== false;
      const nullSafetyHints = s['kotlin.diagnostics.nullSafetyHints'] !== false;
      const androidSupport = s['kotlin.completion.androidSupport'] !== false;
      const typeHints = s['kotlin.inlayHints.typeHints'] !== false;
      const paramHints = s['kotlin.inlayHints.parameterHints'] !== false;
      const tabSize = s['kotlin.format.tabSize'] ?? 4;
      return {
        hover: enabled,
        completion: enabled,
        linting: enabled && diagEnable,
        inlayHints: enabled && (typeHints || paramHints),
        semanticTokens: enabled,
        references: enabled,
        documentHighlight: enabled,
        documentSymbol: enabled,
        codeActions: enabled,
        foldingRange: enabled,
        tabSize,
        initializationOptions: {
          kotlin: {
            compiler: { jvm: { target: '17' } },
            diagnostics: {
              enabled: diagEnable,
              unused: unusedWarn,
              nullSafetyHints,
            },
            completion: { androidSupport },
            inlayHints: {
              typeHints,
              parameterHints: paramHints,
            },
            hints: {
              typeHints,
              parameterHints: paramHints,
              chainedHints: false,
            },
            formatting: { tabSize },
          },
        },
      };
    },
  };
}

function formatKotlinText(source, tabSize = 4) {
  const unit = ' '.repeat(Math.max(2, tabSize));
  const lines = source.replace(/\r\n/g, '\n').split('\n');
  let indent = 0;
  let inRawString = false;
  const out = [];

  for (const rawLine of lines) {
    if (inRawString) {
      out.push(rawLine);
      const tqCount = (rawLine.match(/"""/g) || []).length;
      if (tqCount % 2 === 1) inRawString = false;
      continue;
    }
    const trimmed = rawLine.trim();
    if (!trimmed) {
      if (out.length && out[out.length - 1] !== '') out.push('');
      continue;
    }
    if (/^[}\])]/.test(trimmed)) {
      indent = Math.max(0, indent - 1);
    }
    const isContDot = /^\??\./.test(trimmed);
    const pad = unit.repeat(indent + (isContDot ? 1 : 0));
    out.push(pad + trimmed);

    const tqCount = (trimmed.match(/"""/g) || []).length;
    if (tqCount % 2 === 1) {
      inRawString = true;
      continue;
    }

    const stripped = trimmed
      .replace(/\/\/.*$/, '')
      .replace(/"([^"\\]|\\.)*"/g, '""')
      .replace(/'([^'\\]|\\.)*'/g, "''");
    const opens = (stripped.match(/[{\[(]/g) || []).length;
    const closes = (stripped.match(/[}\])]/g) || []).length;
    const startsClose = /^[}\])]/.test(trimmed);
    if (opens > closes) {
      indent += startsClose ? opens - closes + 1 : opens - closes;
    } else if (closes > opens && !startsClose) {
      indent = Math.max(0, indent - (closes - opens));
    }
  }
  return out.join('\n').trimEnd() + '\n';
}

export function activate(context) {
  const reg = lsp.registerServer(KOTLIN_LANGS, buildServerConfig());
  if (reg && typeof reg.dispose === 'function') {
    context.subscriptions.push(reg);
  } else {
    context.subscriptions.push({
      dispose: () => lsp.unregisterServer(KOTLIN_LANGS),
    });
  }

  const getStatusCfg = () => {
    const cfg = workspace.getConfiguration?.('kotlin');
    return {
      enabled: cfg?.get?.('statusBar.enabled', true) !== false,
      mode: cfg?.get?.('server.mode', 'web-worker') || 'web-worker',
    };
  };

  let lastState = { languageId: 'kotlin', state: 'ready', detail: '' };
  const initialCfg = getStatusCfg();

  const statusBar = window.statusBar?.registerItem?.({
    id: 'kotlin-lsp-status',
    alignment: 'right',
    priority: 86,
    icon: 'code',
    label: '{Kotlin}',
    when: "activeTabType == 'code' && editorLangId == 'kotlin'",
    hidden: !initialCfg.enabled,
    tooltip: 'Kotlin Language Server (Click for controls)',
    command: 'kotlin.lspActions',
  });
  if (statusBar) context.subscriptions.push(statusBar);

  const renderStatus = (detail) => {
    if (!statusBar?.update) return;
    const cfg = getStatusCfg();
    if (!cfg.enabled) {
      statusBar.update({ hidden: true });
      return;
    }
    const state = detail?.state || 'ready';
    if (state === 'starting') {
      statusBar.update({
        hidden: false,
        label: '{Kotlin} Starting…',
        icon: 'sync',
        spin: true,
        color: undefined,
        tooltip: 'Starting Kotlin Language Server…',
      });
    } else if (state === 'stopped') {
      statusBar.update({
        hidden: false,
        label: '{Kotlin} Off',
        icon: 'debug-stop',
        spin: false,
        color: undefined,
        tooltip: 'Kotlin Language Server Stopped (Click for options)',
      });
    } else if (state === 'error') {
      statusBar.update({
        hidden: false,
        label: '{Kotlin} Error',
        icon: 'error',
        spin: false,
        color: 'var(--ms-error, #f14c4c)',
        tooltip: detail?.detail || 'Kotlin Language Server Error',
      });
    } else {
      statusBar.update({
        hidden: false,
        label: '{Kotlin}',
        icon: 'code',
        spin: false,
        color: undefined,
        tooltip: detail?.detail || `Kotlin Language Server Ready (${cfg.mode})`,
      });
    }
  };

  const onLspStatus = (ev) => {
    const detail = ev?.detail;
    if (!detail || detail.languageId !== 'kotlin') return;
    lastState = detail;
    renderStatus(detail);
  };

  if (typeof globalThis.window !== 'undefined' && typeof globalThis.window.addEventListener === 'function') {
    globalThis.window.addEventListener('ms-lsp-status-changed', onLspStatus);
    context.subscriptions.push({
      dispose: () => globalThis.window.removeEventListener('ms-lsp-status-changed', onLspStatus),
    });
  }

  const cfgSub = workspace.onDidChangeConfiguration?.(() => renderStatus(lastState));
  if (cfgSub && typeof cfgSub.dispose === 'function') context.subscriptions.push(cfgSub);

  const startCmd = commands.registerCommand('kotlin.startServer', async () => {
    renderStatus({ languageId: 'kotlin', state: 'starting' });
    const r = lsp.registerServer(KOTLIN_LANGS, buildServerConfig());
    if (r && typeof r.dispose === 'function') context.subscriptions.push(r);
    try {
      await lsp.startServer?.('kotlin');
    } catch (_) {}
    try {
      globalThis.window?.dispatchEvent?.(new CustomEvent('ms-lsp-start', { detail: { langs: KOTLIN_LANGS } }));
    } catch (_) {}
    window.showInformationMessage('Kotlin language server starting…');
  });

  const stopCmd = commands.registerCommand('kotlin.stopServer', () => {
    try {
      lsp.stopServer?.('kotlin');
      globalThis.window?.dispatchEvent?.(new CustomEvent('ms-lsp-stop', { detail: { langs: KOTLIN_LANGS } }));
    } catch (_) {}
    renderStatus({ languageId: 'kotlin', state: 'stopped' });
    window.showInformationMessage('Kotlin language server stopped.');
  });

  const restartCmd = commands.registerCommand('kotlin.restartServer', () => {
    renderStatus({ languageId: 'kotlin', state: 'starting' });
    try {
      lsp.stopServer?.('kotlin');
      lsp.unregisterServer?.(KOTLIN_LANGS);
    } catch (_) {}
    const r = lsp.registerServer(KOTLIN_LANGS, buildServerConfig());
    if (r && typeof r.dispose === 'function') context.subscriptions.push(r);
    try {
      globalThis.window?.dispatchEvent?.(new CustomEvent('ms-lsp-restart', { detail: { langs: KOTLIN_LANGS } }));
    } catch (_) {}
    window.showInformationMessage('Kotlin language server restarting…');
  });

  const modeCmd = commands.registerCommand('kotlin.selectServerMode', () => {
    const cfg = workspace.getConfiguration?.('kotlin');
    const cur = cfg?.get?.('server.mode', 'web-worker') || 'web-worker';
    const next = cur === 'terminal' ? 'web-worker' : 'terminal';
    cfg?.update?.('server.mode', next);
    try {
      globalThis.window?.dispatchEvent?.(
        new CustomEvent('ms-lsp-restart', { detail: { langs: KOTLIN_LANGS, mode: next } }),
      );
    } catch (_) {}
    window.showInformationMessage(
      next === 'terminal'
        ? 'Kotlin LSP switched to Terminal mode (kotlin-language-server).'
        : 'Kotlin LSP switched to Built-in Web Worker mode.',
    );
  });

  const organizeImportsCmd = commands.registerCommand('kotlin.organizeImports', () => {
    const editor = window.activeTextEditor;
    if (!editor?.document) return window.showErrorMessage('No active Kotlin file.');
    const text = editor.document.getText();
    const lines = text.split('\n');
    const importLines = [];
    const firstIdx = lines.findIndex((l) => /^\s*import\s+/.test(l));
    if (firstIdx === -1) return window.showInformationMessage('No Kotlin imports to organize.');
    let lastIdx = firstIdx;
    for (let i = firstIdx; i < lines.length; i++) {
      if (/^\s*import\s+/.test(lines[i])) {
        importLines.push(lines[i].trim().replace(/;+$/, ''));
        lastIdx = i;
      } else if (lines[i].trim() !== '') {
        break;
      }
    }
    const rank = (s) => {
      if (/^import\s+android\./.test(s)) return 0;
      if (/^import\s+androidx\./.test(s)) return 1;
      if (/^import\s+com\./.test(s)) return 2;
      if (/^import\s+java\./.test(s) || /^import\s+javax\./.test(s)) return 3;
      if (/^import\s+kotlin\./.test(s) || /^import\s+kotlinx\./.test(s)) return 4;
      return 5;
    };
    const uniqueSorted = [...new Set(importLines)].sort((a, b) => rank(a) - rank(b) || a.localeCompare(b));
    editor.edit((eb) => {
      eb.replace(firstIdx + 1, 1, lastIdx + 1, lines[lastIdx].length + 1, uniqueSorted.join('\n'));
    });
    window.showInformationMessage('Kotlin imports organized.');
  });

  const formatCmd = commands.registerCommand('kotlin.formatDocument', () => {
    const editor = window.activeTextEditor;
    if (!editor?.document) return window.showErrorMessage('No active Kotlin file.');
    const cfg = workspace.getConfiguration?.('kotlin');
    const tabSize = cfg?.get?.('format.tabSize', 4) || 4;
    const text = editor.document.getText();
    const lines = text.split('\n');
    const formatted = formatKotlinText(text, tabSize);
    editor.edit((eb) => {
      eb.replace(1, 1, lines.length, lines[lines.length - 1].length + 1, formatted);
    });
    window.showInformationMessage('Kotlin document formatted.');
  });

  const runCmd = commands.registerCommand('kotlin.runFile', () => {
    const editor = window.activeTextEditor;
    if (!editor?.document) return window.showErrorMessage('No active Kotlin file to run.');
    const rawUri = decodeURIComponent(editor.document.uri.replace('file://', ''));
    const parts = rawUri.split('/');
    const fileName = parts.pop();
    const dir = parts.join('/') || '.';
    let terminal = window.terminals?.find((t) => t.name === 'Kotlin');
    if (!terminal) terminal = window.createTerminal({ name: 'Kotlin' });
    terminal.show();
    if (fileName && fileName.endsWith('.kts')) {
      terminal.sendText(`clear && cd "${dir}" && kotlinc -script "${fileName}"`);
    } else {
      terminal.sendText(
        `clear && cd "${dir}" && kotlinc "${fileName}" -include-runtime -d "\${TMPDIR:-\$PREFIX/tmp}/kotlin_out.jar" && java -jar "\${TMPDIR:-\$PREFIX/tmp}/kotlin_out.jar"`,
      );
    }
  });

  const installServerCmd = commands.registerCommand('kotlin.installServer', () => {
    let terminal = window.terminals?.find((t) => t.name === 'Kotlin');
    if (!terminal) terminal = window.createTerminal({ name: 'Kotlin' });
    terminal.show();
    const steps = buildPostInstall().join(' && ');
    terminal.sendText(`rm -rf "$PREFIX/share/kotlin-ls" "$PREFIX/bin/kotlin-ls-mscode" && ${steps}`);
    window.showInformationMessage('Installing kotlin-language-server into $PREFIX/share/kotlin-ls…');
  });

  const lspActionsCmd = commands.registerCommand('kotlin.lspActions', async () => {
    const mode = getStatusCfg().mode;
    const picked = await window.showQuickPick?.(
      [
        { id: 'restart', label: 'Restart Kotlin Server', leftIcon: 'refresh', description: `Current mode: ${mode}` },
        { id: 'start', label: 'Start Kotlin Server', leftIcon: 'play', description: 'Start or resume Kotlin LSP' },
        { id: 'stop', label: 'Stop Kotlin Server', leftIcon: 'debug-stop', description: 'Stop active Kotlin LSP' },
        {
          id: 'mode',
          label: 'Switch Server Mode',
          leftIcon: 'arrow-swap',
          description: mode === 'terminal' ? 'Switch to Web Worker (offline)' : 'Switch to Terminal (kotlin-language-server)',
        },
        { id: 'organize', label: 'Organize Imports', leftIcon: 'list-ordered', description: 'Sort & deduplicate Kotlin imports' },
        { id: 'format', label: 'Format Document', leftIcon: 'symbol-keyword', description: 'Format active Kotlin file' },
        { id: 'run', label: 'Run Kotlin File', leftIcon: 'debug-start', description: 'Compile & run with kotlinc + java' },
        { id: 'install', label: 'Reinstall Terminal LSP', leftIcon: 'cloud-download', description: 'Download kotlin-language-server into $PREFIX' },
      ],
      { placeHolder: 'Kotlin Language Server' },
    );
    if (!picked) return;
    const cmdMap = {
      restart: 'kotlin.restartServer',
      start: 'kotlin.startServer',
      stop: 'kotlin.stopServer',
      mode: 'kotlin.selectServerMode',
      organize: 'kotlin.organizeImports',
      format: 'kotlin.formatDocument',
      run: 'kotlin.runFile',
      install: 'kotlin.installServer',
    };
    const id = cmdMap[picked.id];
    if (id) void commands.executeCommand(id);
  });

  context.subscriptions.push(
    startCmd,
    stopCmd,
    restartCmd,
    modeCmd,
    organizeImportsCmd,
    formatCmd,
    runCmd,
    installServerCmd,
    lspActionsCmd,
  );
}

export function deactivate() {
  try { lsp.unregisterServer(KOTLIN_LANGS); } catch (_) {}
}
