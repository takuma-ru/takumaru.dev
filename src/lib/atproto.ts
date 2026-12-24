import { ATPROTO_DID } from '../data/portfolio';

export interface AtprotoDidOptions {
  readonly did?: string;
  readonly cacheControl?: string;
}

const DEFAULT_ATPROTO_CACHE_CONTROL = 'public, max-age=300';

/**
 * Builds the plain-text HTTPS handle verification response for /.well-known/atproto-did.
 */
export function createAtprotoDidResponse(options: AtprotoDidOptions = {}): Response {
  return new Response(options.did ?? ATPROTO_DID, {
    status: 200,
    headers: {
      'Content-Type': 'text/plain; charset=utf-8',
      'Cache-Control': options.cacheControl ?? DEFAULT_ATPROTO_CACHE_CONTROL,
      'X-Content-Type-Options': 'nosniff',
    },
  });
}
