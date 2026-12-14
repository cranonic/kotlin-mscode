// types/modules/analytics/analytics.d.ts

declare module '@mscode/api' {
  export type AnalyticsSignal =
    | 'activity'
    | 'projectMetrics'
    | 'diagnostics'
    | 'git'
    | 'terminal'
    | 'fileMetadata';

  export interface ClearAnalyticsOptions {
    scope: 'lastDays' | 'project' | 'all';
    days?: number;
    projectKey?: string;
  }

  /**
   * Per-project IndexedDB analytics & reporting API (opt-in, off by default).
   */
  export namespace analytics {
    /** Returns whether the master analytics switch is currently enabled in Settings. */
    export function isEnabled(): boolean;

    /** Returns whether a specific analytics signal is enabled. */
    export function isSignalEnabled(signal: AnalyticsSignal): boolean;

    /** High-level summary for the current (or specified) project over the last N days. */
    export function getProjectSummary(projectKey?: string, days?: number): Promise<Record<string, unknown>>;

    /** Daily coding activity time-series (activeMs, edits, saves, hourlyActivity, languages). */
    export function getActivityTimeSeries(projectKey?: string, days?: number): Promise<Array<Record<string, unknown>>>;

    /** Latest project structure & language breakdown (files, LOC, bytes per language). */
    export function getLanguageBreakdown(projectKey?: string): Promise<Record<string, unknown> | null>;

    /** Diagnostics error/warning trend over time. */
    export function getDiagnosticsTrend(projectKey?: string, days?: number): Promise<Array<Record<string, unknown>>>;

    /** Git commit velocity & diff stats over time. */
    export function getGitVelocity(projectKey?: string, days?: number): Promise<Array<Record<string, unknown>>>;

    /** Aggregated terminal command frequency & runtime breakdown. */
    export function getTerminalCommandStats(projectKey?: string, days?: number): Promise<Array<Record<string, unknown>>>;

    /** Complete bundled report payload ready for visual dashboards & graph renderers. */
    export function getFullProjectReport(projectKey?: string, days?: number): Promise<Record<string, unknown>>;

    /** Trigger a fresh project structure / LOC scan for the active (or specified) workspace. */
    export function scanProjectMetrics(workspacePath?: string): Promise<Record<string, unknown> | null>;

    /** File open/edit metadata summary from `file_metadata` store. */
    export function getFileStats(limit?: number): Promise<Array<Record<string, unknown>>>;

    /** Storage usage report (bytes + counts per signal and per project). */
    export function getStorageUsage(projectKey?: string): Promise<Record<string, unknown>>;

    /** Clear analytics data by time window (`lastDays`), current `project`, or `all`. */
    export function clearAnalytics(options: ClearAnalyticsOptions): Promise<void>;
  }
}
