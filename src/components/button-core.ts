export type ButtonVariant = 'text' | 'icon';
export type ButtonSize = 'default' | 'compact';
export type ButtonResponsive = 'icon-on-narrow' | 'full-on-narrow';
export type ButtonType = 'button' | 'submit' | 'reset';

export interface ButtonIconRect {
  readonly x: number;
  readonly y: number;
  readonly width: number;
  readonly height: number;
  readonly rx?: number;
}

export interface ButtonIconDefinition {
  readonly paths: readonly string[];
  readonly rects?: readonly ButtonIconRect[];
}

export const BUTTON_ICON_SVG_ATTRS = {
  width: '18',
  height: '18',
  viewBox: '0 0 24 24',
  fill: 'none',
  stroke: 'currentColor',
  'stroke-width': '1.6',
  'stroke-linecap': 'round',
  'stroke-linejoin': 'round',
  'aria-hidden': 'true',
  focusable: 'false',
} as const;

export const BUTTON_ICONS = {
  search: {
    paths: ['M16 16l4.5 4.5 M17 10.5a6.5 6.5 0 1 1-13 0 6.5 6.5 0 0 1 13 0Z'],
  },
  previous: {
    paths: ['M20 12H4m7-7-7 7 7 7'],
  },
  next: {
    paths: ['M4 12h16m-7-7 7 7-7 7'],
  },
  close: {
    paths: ['M6 6l12 12M18 6 6 18'],
  },
  copy: {
    rects: [{ x: 8, y: 8, width: 12, height: 13, rx: 2 }],
    paths: ['M15 8V5a2 2 0 0 0-2-2H5a2 2 0 0 0-2 2v9a2 2 0 0 0 2 2h3'],
  },
} as const satisfies Record<string, ButtonIconDefinition>;

export type ButtonIconName = keyof typeof BUTTON_ICONS;

export type ButtonClassInput =
  | string
  | false
  | null
  | undefined
  | Record<string, boolean | null | undefined>
  | readonly ButtonClassInput[];

export interface ButtonStyleOptions {
  readonly variant?: ButtonVariant;
  readonly size?: ButtonSize;
  readonly responsive?: ButtonResponsive;
  readonly extraClass?: ButtonClassInput;
}

const RESERVED_BUTTON_CLASSES = new Set([
  'button',
  'button-icon',
  'button-compact',
  'button-icon-on-narrow',
  'button-full-on-narrow',
  'button-label',
  'button-label-collapsible',
  'button-shortcut',
]);

function collectClassTokens(input: ButtonClassInput, out: string[]): void {
  if (!input) return;
  if (typeof input === 'string') {
    for (const token of input.split(/\s+/)) {
      if (token && !RESERVED_BUTTON_CLASSES.has(token)) {
        out.push(token);
      }
    }
    return;
  }
  if (Array.isArray(input)) {
    for (const item of input) {
      collectClassTokens(item, out);
    }
    return;
  }
  if (typeof input === 'object') {
    for (const [key, enabled] of Object.entries(input)) {
      if (enabled) {
        collectClassTokens(key, out);
      }
    }
  }
}

export function getButtonClasses({
  variant = 'text',
  size = 'default',
  responsive,
  extraClass,
}: ButtonStyleOptions = {}): string {
  const classes = ['button'];
  if (variant === 'icon') {
    classes.push('button-icon');
  }
  if (size === 'compact') {
    classes.push('button-compact');
  }
  if (responsive === 'icon-on-narrow') {
    classes.push('button-icon-on-narrow');
  } else if (responsive === 'full-on-narrow') {
    classes.push('button-full-on-narrow');
  }
  collectClassTokens(extraClass, classes);
  return classes.join(' ');
}

export function normalizeButtonType(type?: ButtonType): ButtonType {
  return type ?? 'button';
}

export function normalizePressedState(
  pressed: boolean | undefined,
  ariaPressed?: boolean | 'true' | 'false' | 'mixed',
): 'true' | 'false' | 'mixed' | undefined {
  if (ariaPressed !== undefined) {
    return typeof ariaPressed === 'boolean' ? (ariaPressed ? 'true' : 'false') : ariaPressed;
  }
  if (pressed !== undefined) {
    return pressed ? 'true' : 'false';
  }
  return undefined;
}
