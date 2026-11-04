import { createClerkClient } from "@clerk/backend";

let cachedClient: ReturnType<typeof createClerkClient> | null = null;
const identityCache = new Map<
  string,
  { expiresAt: number; user: Awaited<ReturnType<ReturnType<typeof createClerkClient>["users"]["getUser"]>> }
>();
const identityCacheMs = 30_000;

export function getClerkClient() {
  const secretKey = process.env.CLERK_SECRET_KEY?.trim();
  if (!secretKey) throw new Error("CLERK_SECRET_KEY is not configured");
  if (!cachedClient) {
    cachedClient = createClerkClient({
      secretKey,
      publishableKey: process.env.CLERK_PUBLISHABLE_KEY?.trim(),
    });
  }
  return cachedClient;
}

export async function getClerkUser(userId: string) {
  const cached = identityCache.get(userId);
  if (cached && cached.expiresAt > Date.now()) return cached.user;

  const user = await getClerkClient().users.getUser(userId);
  if (identityCache.size >= 1_000) {
    const firstKey = identityCache.keys().next().value;
    if (firstKey) identityCache.delete(firstKey);
  }
  identityCache.set(userId, { user, expiresAt: Date.now() + identityCacheMs });
  return user;
}
