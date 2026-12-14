// types/modules/window/toast.d.ts

declare module '@mscode/api' {
  export type ToastType = 'default' | 'info' | 'success' | 'warning' | 'error';

  export type ToastPosition =
    | 'top-left'
    | 'top-center'
    | 'top-right'
    | 'bottom-left'
    | 'bottom-center'
    | 'bottom-right';

  export interface ToastAction {
    label: string;
    onClick: () => void;
  }

  export interface ToastOptions {
    type?: ToastType;
    position?: ToastPosition;
    duration?: number;
    description?: string;
    icon?: string;
    action?: ToastAction;
    className?: string;
    style?: Record<string, string | number>;
  }

  export interface ToastHandle {
    readonly id: string;
    dismiss(): void;
  }

  export namespace window {
    export namespace toast {
      export function show(message: string, options?: ToastOptions): ToastHandle;
      export function success(message: string, options?: ToastOptions): ToastHandle;
      export function error(message: string, options?: ToastOptions): ToastHandle;
      export function warning(message: string, options?: ToastOptions): ToastHandle;
      export function info(message: string, options?: ToastOptions): ToastHandle;
      export function loading(message: string, options?: ToastOptions): ToastHandle;
      export function dismiss(id: string): void;
    }
  }
}