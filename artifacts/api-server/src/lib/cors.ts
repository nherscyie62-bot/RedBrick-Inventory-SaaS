export function allowedCorsOrigins(value: string | undefined, production: boolean): string[] {
  const origins = (value ?? "").split(",").map((origin) => origin.trim()).filter(Boolean);
  if (production && !origins.length) throw new Error("CORS_ORIGINS is required in production");
  return origins.map((origin) => {
    const url = new URL(origin);
    if (!["https:", "http:"].includes(url.protocol) || url.origin !== origin || url.username || url.password) {
      throw new Error("CORS_ORIGINS must contain comma-separated HTTP(S) origins without paths or trailing slashes");
    }
    return url.origin;
  });
}
