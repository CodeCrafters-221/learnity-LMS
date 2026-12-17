const siteUrl = process.env.SITE_URL ?? process.env.APP_URL ?? "http://localhost:3000";

function getTrustedOrigins(): string[] {
  const origins = new Set<string>(["http://localhost:3000", "http://127.0.0.1:3000"]);
  for (const candidate of [siteUrl, process.env.APP_URL, process.env.SITE_URL]) {
    if (candidate && /^https?:\/\//i.test(candidate.trim())) {
      try {
        origins.add(new URL(candidate.trim()).origin);
      } catch {
        // Ignore invalid URL placeholders like MY_APP_URL
      }
    }
  }
  return Array.from(origins);
}

export function getAuthOptions() {
  const googleClientId = process.env.GOOGLE_CLIENT_ID?.trim();
  const googleClientSecret = process.env.GOOGLE_CLIENT_SECRET?.trim();

  return {
    basePath: "/api/better-auth",
    baseURL: siteUrl,
    trustedOrigins: getTrustedOrigins(),
    emailAndPassword: {
      enabled: true,
      requireEmailVerification: false,
      minPasswordLength: 8,
    },
    ...(googleClientId && googleClientSecret
      ? {
          socialProviders: {
            google: {
              clientId: googleClientId,
              clientSecret: googleClientSecret,
            },
          },
        }
      : {}),
  };
}
