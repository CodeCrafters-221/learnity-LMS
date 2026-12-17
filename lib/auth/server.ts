import { betterAuth } from "better-auth";
import { nextCookies } from "better-auth/next-js";

const siteUrl = process.env.SITE_URL ?? process.env.APP_URL ?? "http://localhost:3000";

export function getAuthOptions() {
  const googleClientId = process.env.GOOGLE_CLIENT_ID?.trim();
  const googleClientSecret = process.env.GOOGLE_CLIENT_SECRET?.trim();

  return {
    basePath: "/api/better-auth",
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
    plugins: [nextCookies()],
  };
}

export const auth = betterAuth(getAuthOptions());

export type Session = typeof auth extends {
  api: { getSession: () => Promise<infer S> };
}
  ? S
  : never;
