import { sendPasswordResetEmail, sendVerificationEmail as sendBrevoVerificationEmail } from '../brevo';

const siteUrl = process.env.SITE_URL ?? process.env.APP_URL ?? "http://localhost:3000";

function getAppOrigin(): string {
  for (const candidate of [process.env.SITE_URL, process.env.APP_URL, siteUrl]) {
    if (candidate && /^https?:\/\//i.test(candidate.trim())) {
      try {
        return new URL(candidate.trim()).origin;
      } catch {
        // Ignore invalid URL placeholders like MY_APP_URL
      }
    }
  }
  return "http://localhost:3000";
}

function getTrustedOrigins(): string[] {
  const origins = new Set<string>();
  for (const candidate of [siteUrl, process.env.APP_URL, process.env.SITE_URL]) {
    if (candidate && /^https?:\/\//i.test(candidate.trim())) {
      try {
        origins.add(new URL(candidate.trim()).origin);
      } catch {
        // Ignore invalid URL placeholders like MY_APP_URL
      }
    }
  }
  const hasHttpsOrigin = Array.from(origins).some((o) => o.startsWith('https://'));
  if (process.env.NODE_ENV !== 'production' && !hasHttpsOrigin) {
    origins.add('http://localhost:3000');
    origins.add('http://127.0.0.1:3000');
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
  };
}
