export type ButtonVariant = 'text' | 'icon';
export type ButtonSize = 'default' | 'compact';
export type ButtonResponsive = 'icon-on-narrow' | 'full-on-narrow';
export type ButtonTone = 'default' | 'accent';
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
  readonly mode?: 'stroke' | 'fill';
  readonly fillRule?: 'nonzero' | 'evenodd';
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
  check: {
    paths: ['M5 13l4 4L19 7'],
  },
  share: {
    paths: ['M4 12v8a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2v-8', 'M16 6l-4-4-4 4', 'M12 2v13'],
  },
  x: {
    mode: 'fill',
    paths: [
      'M18.244 2.25h3.308l-7.227 8.26 8.502 11.24H16.17l-5.214-6.817L4.99 21.75H1.68l7.73-8.835L1.254 2.25H8.08l4.713 6.231zm-1.161 17.52h1.833L7.084 4.126H5.117z',
    ],
  },
  bluesky: {
    mode: 'fill',
    paths: [
      'M12 10.8c-1.087-2.114-4.046-6.053-6.798-7.995C2.566.944 1.561 1.266.902 1.565.139 1.908 0 3.08 0 3.768c0 .69.378 5.65.624 6.479.815 2.736 3.713 3.66 6.383 3.364.136-.02.275-.039.415-.056-.138.022-.276.04-.415.056-3.912.58-7.387 2.005-2.83 7.078 5.013 5.19 6.87-1.113 7.823-4.308.953 3.195 2.05 9.271 7.733 4.308 4.267-4.308 1.172-6.498-2.74-7.078a8.741 8.741 0 0 1-.415-.056c.14.017.279.036.415.056 2.67.297 5.568-.628 6.383-3.364.246-.828.624-5.79.624-6.478 0-.69-.139-1.861-.902-2.206-.659-.298-1.664-.62-4.3 1.24C16.046 4.748 13.087 8.687 12 10.8Z',
    ],
  },
  reddit: {
    mode: 'fill',
    fillRule: 'evenodd',
    paths: [
      'M12 0A12 12 0 0 0 0 12a12 12 0 0 0 12 12 12 12 0 0 0 12-12A12 12 0 0 0 12 0zm5.01 4.744c.688 0 1.25.561 1.25 1.249a1.25 1.25 0 0 1-2.498.056l-2.597-.547-.8 3.747c1.824.07 3.48.632 4.674 1.488.308-.309.73-.491 1.207-.491.968 0 1.754.786 1.754 1.754 0 .716-.435 1.333-1.01 1.614a3.111 3.111 0 0 1 .042.52c0 2.694-3.13 4.87-7.004 4.87-3.874 0-7.004-2.176-7.004-4.87 0-.183.015-.366.043-.534A1.748 1.748 0 0 1 4.028 12c0-.968.786-1.754 1.754-1.754.463 0 .898.196 1.207.49 1.207-.883 2.878-1.43 4.744-1.487l.885-4.182a.342.342 0 0 1 .14-.197.35.35 0 0 1 .238-.042l2.906.617a1.214 1.214 0 0 1 1.108-.701zM9.25 12C8.561 12 8 12.562 8 13.25c0 .687.561 1.248 1.25 1.248.687 0 1.248-.561 1.248-1.249 0-.688-.561-1.249-1.249-1.249zm5.5 0c-.687 0-1.248.561-1.248 1.25 0 .687.561 1.248 1.249 1.248.688 0 1.249-.561 1.249-1.249 0-.687-.562-1.249-1.25-1.249zm-5.466 3.99a.327.327 0 0 0-.231.094.33.33 0 0 0 0 .463c.842.842 2.484.913 2.961.913.477 0 2.105-.056 2.961-.913a.361.361 0 0 0 .029-.463.33.33 0 0 0-.464 0c-.547.533-1.684.73-2.512.73-.828 0-1.979-.196-2.512-.73a.326.326 0 0 0-.232-.095z',
    ],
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
  readonly tone?: ButtonTone;
  readonly extraClass?: ButtonClassInput;
}

const RESERVED_BUTTON_CLASSES = new Set([
  'button',
  'button-icon',
  'button-compact',
  'button-icon-on-narrow',
  'button-full-on-narrow',
  'button-accent',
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
  tone = 'default',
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
  if (tone === 'accent') {
    classes.push('button-accent');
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
