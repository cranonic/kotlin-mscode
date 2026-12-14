// types/modules/tasks/tasks.d.ts

declare module '@mscode/api' {
  export type TaskExecType = TerminalBackend;

  export interface TaskExecution {
    readonly command: string;
    readonly result: Promise<{ exitCode: number }>;
    terminate(): void;
  }

  export interface TaskExecuteOptions extends DualBackendOptions {
    cwd?: string;
    channel?: string | false;
    /** Skip resolveExecBackend and force this backend. */
    execType?: TaskExecType;
  }

  export interface TaskOptions {
    cwd?: string;
    outputChannel?: string;
    execType?: TaskExecType;
    preferred?: TaskExecType;
    backends?: TaskExecType[];
  }

  export namespace tasks {
    export function runInBackground(command: string, options?: TaskOptions): TaskExecution;

    export function execute(
      cmd: string,
      onData: (data: string) => void,
      options: TaskExecuteOptions,
    ): TaskExecution;
    export function execute(
      cmd: string,
      cwd?: string,
      onData?: (data: string) => void,
      channelOrExecType?: string | false | TaskExecType,
      execType?: TaskExecType,
    ): TaskExecution;
  }
}