import { betterAuth } from "better-auth";
import { nextCookies } from "better-auth/next-js";
import { sendPasswordResetEmail, sendVerificationEmail as sendBrevoVerificationEmail } from "@/convex/lib/brevo";

const siteUrl = process.env.SITE_URL ?? process.env.APP_URL ?? "http://localhost:3000";

function getAppOrigin(): string {
  for (const candidate of [process.env.SITE_URL, process.env.APP_URL, siteUrl]) {
    if (candidate && /^https?:\/\//i.test(candidate.trim())) {
      try {
        return new URL(candidate.trim()).origin;
      } catch {
        // Ignore invalid URL placeholders
      }
    }
  }
  return "http://localhost:3000";
}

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
      resetPasswordTokenExpiresIn: 60 * 60, // 1 heure
      sendResetPassword: async ({
        user,
        token,
      }: {
        user: { email: string; name?: string | null };
        url: string;
        token: string;
      }) => {
        const resetUrl = `${getAppOrigin()}/mot-de-passe?step=reset&token=${encodeURIComponent(token)}`;
        await sendPasswordResetEmail({
          toEmail: user.email,
          toName: user.name ?? undefined,
          resetUrl,
          expiresInMinutes: 60,
        });
      },
    },
    emailVerification: {
      sendOnSignUp: true,
      autoSignInAfterVerification: true,
      sendVerificationEmail: async ({
        user,
        url,
      }: {
        user: { email: string; name?: string | null };
        url: string;
        token: string;
      }) => {
        await sendBrevoVerificationEmail({
          toEmail: user.email,
          toName: user.name ?? undefined,
          verifyUrl: url,
        });
      },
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
