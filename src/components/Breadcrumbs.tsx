export interface BreadcrumbItem {
  readonly name: string;
  readonly path: string;
}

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
            <li key={item.path} style={{ marginInlineStart: `${index}rem` }}>
              {isLast ? (
                <span aria-current="page">{item.name}</span>
              ) : (
                <a class="work-link" href={item.path}>
                  {item.name}
                </a>
              )}
            </li>
          );
        })}
      </ol>
    </nav>
  );
}
