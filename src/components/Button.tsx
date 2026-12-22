import type { JSX, PropsWithChildren } from 'hono/jsx';
import {
  BUTTON_ICON_SVG_ATTRS,
  BUTTON_ICONS,
  getButtonClasses,
  normalizeButtonType,
  normalizePressedState,
  type ButtonIconDefinition,
  type ButtonIconName,
  type ButtonResponsive,
  type ButtonSize,
  type ButtonType,
  type ButtonVariant,
} from './button-core';

export type { ButtonIconName, ButtonResponsive, ButtonSize, ButtonType, ButtonVariant };

export type ButtonProps = PropsWithChildren<JSX.IntrinsicElements['button']> & {
  variant?: ButtonVariant;
  size?: ButtonSize;
  responsive?: ButtonResponsive;
  pressed?: boolean;
};

export async function Button({
  variant = 'text',
  size = 'default',
  responsive,
  type,
  pressed,
  class: extraClass,
  'aria-pressed': ariaPressed,
  children,
  ...props
}: ButtonProps) {
  const classes = getButtonClasses({
    variant,
    size,
    responsive,
    extraClass: await extraClass,
  });
  const resolvedAriaPressed = normalizePressedState(
    pressed,
    ariaPressed as boolean | 'true' | 'false' | 'mixed' | undefined,
  );
  return (
    <button
      {...props}
      type={normalizeButtonType(type as ButtonType | undefined)}
      class={classes}
      aria-pressed={resolvedAriaPressed}
    >
      {children}
    </button>
  );
}

export function ButtonLabel({
  collapseOnNarrow = false,
  children,
}: PropsWithChildren<{ collapseOnNarrow?: boolean }>) {
  return (
    <span class={collapseOnNarrow ? 'button-label button-label-collapsible' : 'button-label'}>
      {children}
    </span>
  );
}

export function ButtonShortcut({ children }: PropsWithChildren) {
  return (
    <kbd class="button-shortcut" aria-hidden="true">
      {children}
    </kbd>
  );
}

export function ButtonIcon({ name }: { name: ButtonIconName }) {
  const icon: ButtonIconDefinition = BUTTON_ICONS[name];
  return (
    <svg {...BUTTON_ICON_SVG_ATTRS}>
      {icon.rects?.map((rect, index) => (
        <rect key={index} x={rect.x} y={rect.y} width={rect.width} height={rect.height} rx={rect.rx} />
      ))}
      {icon.paths.map((d, index) => (
        <path key={index} d={d} />
      ))}
    </svg>
  );
}
