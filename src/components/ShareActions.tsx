import type { Locale } from '../data/portfolio';
import { linkAttributes } from '../lib/links';
import { buildShareActionsModel } from '../lib/share';
import { Button, ButtonIcon, ButtonLink } from './Button';

export interface ShareActionsProps {
  readonly url: string;
  readonly title: string;
  readonly locale?: Locale;
}

export function ShareActions({ url, title, locale = 'en' }: ShareActionsProps) {
  const model = buildShareActionsModel({ url, title, locale });
  if (!model) {
    return null;
  }

  return (
    <section
      class="share-actions"
      aria-labelledby="share-actions-label"
      data-share-actions=""
      data-share-url={model.canonicalUrl}
      data-share-title={model.title}
    >
      <div class="share-actions-row">
        <span class="share-label" id="share-actions-label" hidden>
          {model.label}
        </span>
        <div class="share-actions-buttons">
          {model.intents.map((intent) => (
            <ButtonLink
              key={intent.id}
              variant="icon"
              tone="accent"
              {...linkAttributes(intent.href)}
              aria-label={intent.ariaLabel}
              title={intent.ariaLabel}
              data-share-intent={intent.id}
            >
              <ButtonIcon name={intent.id} />
            </ButtonLink>
          ))}
          <Button
            variant="icon"
            tone="accent"
            aria-label={model.copyLabel}
            title={model.copyLabel}
            data-share-copy=""
          >
            <ButtonIcon name="copy" class="share-icon-default" />
            <ButtonIcon name="check" class="share-icon-success" />
          </Button>
          <Button
            variant="icon"
            tone="accent"
            hidden
            aria-label={model.nativeLabel}
            title={model.nativeLabel}
            data-share-native=""
          >
            <ButtonIcon name="share" />
          </Button>
        </div>
      </div>
      <span class="share-status" role="status" aria-live="polite" />
    </section>
  );
}
