/**
 * Railway uses the owner's external Clerk instance. Its configured key must
 * remain unchanged: deriving a key from the hosting domain targets a different
 * Clerk frontend API, which may not exist or have a valid certificate.
 */
export function getClerkPublishableKey(value: string | undefined): string | undefined {
  return value?.trim() || undefined;
}
