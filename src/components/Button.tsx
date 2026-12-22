import type { JSX, PropsWithChildren } from 'hono/jsx';
import {
  BUTTON_ICON_SVG_ATTRS,
  BUTTON_ICONS,
  getButtonClasses,
  normalizeButtonType,
  normalizePressedState,
  type ButtonIconDefinition,
  type ButtonIconName,
  type ButtonSize,
  type ButtonType,
  type ButtonVariant,
} from './button-core';

export type { ButtonIconName, ButtonSize, ButtonType, ButtonVariant };

export type ButtonProps = PropsWithChildren<JSX.IntrinsicElements['button']> & {
  variant?: ButtonVariant;
  size?: ButtonSize;
  pressed?: boolean;
};

export async function Button({
  variant = 'text',
  size = 'default',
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
