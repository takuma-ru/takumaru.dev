import type { JSX, PropsWithChildren } from 'hono/jsx';

type ButtonProps = PropsWithChildren<JSX.IntrinsicElements['button']> & {
  variant?: 'text' | 'icon';
};

export async function Button({ variant = 'text', type = 'button', class: extraClass, children, ...props }: ButtonProps) {
  const classes = ['button', variant === 'icon' && 'button-icon', await extraClass].filter(Boolean).join(' ');
  return <button {...props} type={type} class={classes}>{children}</button>;
}

const paths = {
  search: 'M16 16l4.5 4.5 M17 10.5a6.5 6.5 0 1 1-13 0 6.5 6.5 0 0 1 13 0Z',
  previous: 'M20 12H4m7-7-7 7 7 7',
  next: 'M4 12h16m-7-7 7 7-7 7',
  close: 'M6 6l12 12M18 6 6 18',
};

export function ButtonIcon({ name }: { name: keyof typeof paths }) {
  return (
    <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor"
      stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" focusable="false">
      <path d={paths[name]} />
    </svg>
  );
}
