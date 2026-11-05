/**
 * Railway uses the owner's external Clerk instance. Its configured key must
 * remain unchanged: deriving a key from the hosting domain targets a different
 * Clerk frontend API, which may not exist or have a valid certificate.
 */
export function getClerkPublishableKey(value: string | undefined): string | undefined {
  const key = value?.trim();
  const encodedHost = key?.match(/^pk_(?:test|live)_([A-Za-z0-9+/]+={0,2})$/)?.[1];
  if (!key || !encodedHost) return undefined;

  try {
    const decoded = atob(encodedHost);
    if (!decoded.endsWith('$')) return undefined;
    const hostname = decoded.slice(0, -1);
    const labels = hostname.split('.');
    // A prefix alone is not enough. An empty decoded host can otherwise reach
    // Clerk's loader as https:///npm/... instead of a usable frontend API.
    if (
      hostname.length > 253 ||
      labels.length < 2 ||
      labels.some((label) => !/^[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?$/i.test(label))
    ) return undefined;

    return key;
  } catch {
    return undefined;
  }
}

/** Connection hint only: never replace or derive the supplied Clerk key. */
export function getClerkFrontendOrigin(value: string | undefined): string | undefined {
  const key = getClerkPublishableKey(value);
  if (!key) return undefined;
  return `https://${atob(key.split('_')[2]).slice(0, -1)}`;
}
