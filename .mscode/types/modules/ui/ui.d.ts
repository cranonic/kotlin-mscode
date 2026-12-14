// types/modules/ui/ui.d.ts

declare module '@mscode/api' {
  export type IconName = string;

  export interface CollapsibleProps {
    title: string | import('react').ReactNode;
    defaultExpanded?: boolean;
    expanded?: boolean;
    onToggle?: (expanded: boolean) => void;
    isCollapsible?: boolean;
    iconExpanded?: string | import('react').ReactNode;
    iconCollapsed?: string | import('react').ReactNode;
    fillHeight?: boolean;
    showGuideLine?: boolean;
    makeSticky?: boolean;
    stickyTop?: number;
    stickyZIndex?: number;
    stickyLeft?: number | string;
    style?: import('react').CSSProperties;
    headerStyle?: import('react').CSSProperties;
    titleStyle?: import('react').CSSProperties;
    children: import('react').ReactNode;
    actions?: unknown[];
    actionMenuId?: string;
    maxOverflow?: number;
    rightActions?: import('react').ReactNode;
    onHeaderClick?: (e: unknown) => void;
    onHeaderContextMenu?: (e: unknown) => void;
  }

  export interface ButtonSplitProps
    extends Omit<import('react').ButtonHTMLAttributes<HTMLButtonElement>, 'className'> {
    icon?: import('react').ReactNode;
    iconPosition?: 'left' | 'right';
    label?: import('react').ReactNode;
    className?: string;
    style?: import('react').CSSProperties;
  }

  export interface ButtonProps extends import('react').ButtonHTMLAttributes<HTMLButtonElement> {
    variant?: 'type1' | 'type2';
    icon?: import('react').ReactNode;
    iconPosition?: 'left' | 'right';
    fullWidth?: boolean;
    narrow?: boolean;
    radius?: string;
    customStyle?: import('react').CSSProperties;
    splits?: ButtonSplitProps[];
    splitRatios?: number[];
    splitGap?: string | number;
  }

  export interface SplitButtonOption {
    label: string;
    onClick: () => void;
    disabled?: boolean;
  }

  export interface SplitButtonProps {
    label: string;
    onClick: () => void;
    options: SplitButtonOption[];
    disabled?: boolean;
    fullWidth?: boolean;
    style?: import('react').CSSProperties;
    className?: string;
  }

  export interface IconProps {
    name: IconName | string;
    size?: number;
    color?: string;
    className?: string;
    onClick?: (e: import('react').MouseEvent<HTMLElement>) => void;
    style?: import('react').CSSProperties;
    title?: string;
  }

  export interface InputBoxProps {
    value: string;
    onChange: (val: string) => void;
    placeholder?: string;
    type?: string;
    disabled?: boolean;
    className?: string;
    leftOutsideIcon?: import('react').ReactNode;
    leftInsideIcon?: import('react').ReactNode;
    rightInsideIcons?: import('react').ReactNode;
    rightOutsideIcons?: import('react').ReactNode;
    leftIcon?: import('react').ReactNode;
    insideIcons?: import('react').ReactNode;
    outsideIcons?: import('react').ReactNode;
  }

  export interface ModalProps {
    isOpen: boolean;
    title: string;
    iconName?: IconName | string;
    onClose: () => void;
    children: import('react').ReactNode;
    footerActions?: import('react').ReactNode;
  }

  export interface SelectOption {
    value: string;
    label: string;
    description?: string;
    leftIcon?: import('react').ReactNode;
    rightIcon?: import('react').ReactNode;
    disabled?: boolean;
  }

  export interface SelectProps {
    options: SelectOption[];
    value: string;
    onChange: (value: string) => void;
    style?: import('react').CSSProperties;
    className?: string;
    wrapOptions?: boolean;
    placement?: 'top' | 'bottom';
    disabled?: boolean;
  }

  export interface RichTextProps {
    text?: string;
    onLinkClick?: (target: string) => void;
    className?: string;
  }

  export namespace ui {
    export namespace components {
      export const Collapsible: import('react').FC<CollapsibleProps>;
      export const Button: import('react').FC<ButtonProps>;
      export const SplitButton: import('react').FC<SplitButtonProps>;
      export const Icon: import('react').FC<IconProps>;
      export const InputBox: import('react').FC<InputBoxProps>;
      export const Modal: import('react').FC<ModalProps>;
      export const Select: import('react').FC<SelectProps>;
      export const RichText: import('react').FC<RichTextProps>;
    }
  }
}

declare module '@mscode/ui' {
  import type { FC, ComponentType } from 'react';
  import type {
    ButtonProps,
    SplitButtonProps,
    CollapsibleProps,
    IconProps,
    InputBoxProps,
    ModalProps,
    SelectProps,
    RichTextProps,
  } from '@mscode/api';

  export const Button: FC<ButtonProps>;
  export const SplitButton: FC<SplitButtonProps>;
  export const Collapsible: FC<CollapsibleProps>;
  export const Icon: FC<IconProps>;
  export const InputBox: FC<InputBoxProps>;
  export const Modal: FC<ModalProps>;
  export const Select: FC<SelectProps>;
  export const RichText: FC<RichTextProps>;

  export namespace tabs {
    export function registerTab(type: string, component: ComponentType<Record<string, unknown>>): void;
  }
}