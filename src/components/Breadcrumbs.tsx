import type { BreadcrumbItem } from '../lib/breadcrumbs';

export type { BreadcrumbItem };

export interface BreadcrumbsProps {
  readonly items: readonly BreadcrumbItem[];
  readonly ariaLabel: string;
}

export function Breadcrumbs({ items, ariaLabel }: BreadcrumbsProps) {
  if (items.length === 0) {
    return null;
  }

  return (
    <nav class="breadcrumb" aria-label={ariaLabel}>
      <ol>
        {items.map((item, index) => {
          const isLast = index === items.length - 1;
          return (
            <li
              key={`${index}:${item.path ?? item.name}`}
              style={{ marginInlineStart: `${index}rem` }}
            >
              {isLast ? (
                <span aria-current="page">{item.name}</span>
              ) : item.path ? (
                <a class="work-link" href={item.path} lang={item.lang}>
                  {item.name}
                </a>
              ) : (
                <span lang={item.lang}>{item.name}</span>
              )}
            </li>
          );
        })}
      </ol>
    </nav>
  );
}
