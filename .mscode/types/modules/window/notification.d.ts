// types/modules/window/notification.d.ts

declare module '@mscode/api' {
  import * as React from 'react';

  /**
   * Action configuration for interactive notifications.
   */
  export interface NotificationAction {
    label: string;
    onClick: () => void;
    variant?: 'type1' | 'type2';
    customStyle?: React.CSSProperties;
  }

  export interface ExtensionNotificationOptions {
    title?: string;
    detail?: string;
    fullMessage?: string;
    icon?: string;
    iconUrl?: string;
    modal?: boolean;
    collapsed?: boolean;
    progress?: number;
  }

  /**
   * Controller object to manage a running progress notification.
   */
  export interface ProgressNotification {
    /** The unique ID of the notification. */
    id: string;
    /** Updates the progress message, terminal details, or percentage. */
    report: (updates: {
      title?: string;
      message?: string;
      fullMessage?: string;
      progress?: number;
      collapsed?: boolean;
      icon?: string;
      iconUrl?: string;
    }) => void;
    /** Marks the task as completed and dismisses it after a delay. */
    done: (finalMessage?: string, opts?: { fullMessage?: string }) => void;
    /** Converts the progress notification into an error state. */
    error: (err: string, fullMessage?: string) => void;
  }

  export namespace window {
    
    //  window.notification.* (MS Code Standard)
    export namespace notification {
      /** Shows an information message notification. */
      export function showInformationMessage(message: string, ...items: string[]): string;
      export function showInformationMessage(message: string, ...items: NotificationAction[]): string;
      
      /** Shows an error message notification. */
      export function showErrorMessage(message: string, fullMessage?: string): string;
      
      /** Shows a progress notification that can be updated or completed. */
      export function withProgress(title: string, message: string, opts?: ExtensionNotificationOptions): ProgressNotification;
      
      /** Shows a confirmation dialogue with custom action buttons. */
      export function showConfirmation(title: string, message: string, actions: NotificationAction[], opts?: ExtensionNotificationOptions): string;
      
      /** Dismisses a specific notification by its ID. */
      export function dismissNotification(id: string): void;
    }

    // LEGACY API: window.* (VS Code Backwards Compatibility)
    
    /** Shows an information message notification (VS Code Compatible). */
    export function showInformationMessage(message: string, ...items: string[]): string;
    export function showInformationMessage(message: string, ...items: NotificationAction[]): string;
    
    /** Shows an error message notification (VS Code Compatible). */
    export function showErrorMessage(message: string, fullMessage?: string): string;
    
    /** Shows a progress notification (VS Code Compatible). */
    export function withProgress(title: string, message: string, opts?: ExtensionNotificationOptions): ProgressNotification;
    
    /** Shows a confirmation dialogue with custom action buttons. */
    export function showConfirmation(title: string, message: string, actions: NotificationAction[], opts?: ExtensionNotificationOptions): string;
    
    /** Dismisses a specific notification by its ID. */
    export function dismissNotification(id: string): void;
  }

  /**
   * @example
   * 
   * import { window } from '@mscode/api';
   * 
   * // ────────────────────────────────────────────────────────────────────────
   * // 1 BASIC NOTIFICATIONS (Modern vs Legacy)
   * // ────────────────────────────────────────────────────────────────────────
   * 
   * // MS Code Style (Recommended)
   * window.notification.showInformationMessage("Compiler is ready!");
   * 
   * // Legacy VS Code Style (Still fully supported for easy porting)
   * window.showInformationMessage("Compiler is ready!");
   * 
   */
}