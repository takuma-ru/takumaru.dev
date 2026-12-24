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
  type ButtonTone,
  type ButtonType,
  type ButtonVariant,
} from './button-core';

export type { ButtonIconName, ButtonResponsive, ButtonSize, ButtonTone, ButtonType, ButtonVariant };

export type ButtonProps = PropsWithChildren<JSX.IntrinsicElements['button']> & {
  variant?: ButtonVariant;
  size?: ButtonSize;
  responsive?: ButtonResponsive;
  tone?: ButtonTone;
  pressed?: boolean;
};

export type ButtonLinkProps = PropsWithChildren<JSX.IntrinsicElements['a']> & {
  variant?: ButtonVariant;
  size?: ButtonSize;
  responsive?: ButtonResponsive;
  tone?: ButtonTone;
};

export async function Button({
  variant = 'text',
  size = 'default',
  responsive,
  tone = 'default',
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
    tone,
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

export async function ButtonLink({
  variant = 'text',
  size = 'default',
  responsive,
  tone = 'default',
  class: extraClass,
  children,
  ...props
}: ButtonLinkProps) {
  const classes = getButtonClasses({
    variant,
    size,
    responsive,
    tone,
    extraClass: await extraClass,
  });
  return (
    <a {...props} class={classes}>
      {children}
    </a>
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

export function ButtonIcon({ name, class: extraClass }: { name: ButtonIconName; class?: string }) {
  const icon: ButtonIconDefinition = BUTTON_ICONS[name];
  const isFilled = icon.mode === 'fill';
  const svgAttrs = isFilled
    ? {
        width: BUTTON_ICON_SVG_ATTRS.width,
        height: BUTTON_ICON_SVG_ATTRS.height,
        viewBox: BUTTON_ICON_SVG_ATTRS.viewBox,
        fill: 'currentColor',
        stroke: 'none',
        'aria-hidden': BUTTON_ICON_SVG_ATTRS['aria-hidden'],
        focusable: BUTTON_ICON_SVG_ATTRS.focusable,
      }
    : BUTTON_ICON_SVG_ATTRS;

  return (
    <svg {...svgAttrs} class={extraClass}>
      {icon.rects?.map((rect, index) => (
        <rect key={index} x={rect.x} y={rect.y} width={rect.width} height={rect.height} rx={rect.rx} />
      ))}
      {icon.paths.map((d, index) => (
        <path key={index} d={d} fill-rule={icon.fillRule} />
      ))}
    </svg>
  );
}
