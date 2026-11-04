import { setBaseUrl } from '@workspace/api-client-react';

// An origin only: generated clients already include /api in request paths.
const configured = import.meta.env.VITE_API_URL?.trim();
if (configured) {
  const url = new URL(configured);
  if (!['http:', 'https:'].includes(url.protocol) || url.pathname !== '/' || url.search || url.hash || url.username || url.password) {
    throw new Error('VITE_API_URL must be an HTTP(S) API origin without /api, credentials, or a query string');
  }
  setBaseUrl(url.origin);
}
// Unset in Replit: relative URLs continue to use its shared /api proxy.
