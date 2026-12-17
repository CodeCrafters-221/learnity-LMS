const siteUrl = process.env.SITE_URL ?? process.env.APP_URL ?? "http://localhost:3000";

export function getAuthOptions() {
  const googleClientId = process.env.GOOGLE_CLIENT_ID?.trim();
  const googleClientSecret = process.env.GOOGLE_CLIENT_SECRET?.trim();

  return {
    baseURL: siteUrl,
    trustedOrigins: [siteUrl, "http://localhost:3000"],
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
