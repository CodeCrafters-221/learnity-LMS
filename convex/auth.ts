import { createClient, type GenericCtx } from '@convex-dev/better-auth';
import { convex } from '@convex-dev/better-auth/plugins';
import { betterAuth } from 'better-auth';
import type { DataModel } from './_generated/dataModel';
import { components } from './_generated/api';
import authConfig from './auth.config';
import { getAuthOptions } from './lib/auth/server';

const siteUrl = process.env.SITE_URL ?? process.env.APP_URL ?? 'http://localhost:3000';
const isLocalSite =
  siteUrl.startsWith('http://localhost') || siteUrl.startsWith('http://127.0.0.1');
const trustedOrigins = isLocalSite
  ? Array.from(new Set([siteUrl, 'http://localhost:3000']))
  : [siteUrl];

export const authComponent = createClient<DataModel>(components.betterAuth);

export const createAuth = (
  ctx: GenericCtx<DataModel>,
  { optionsOnly } = { optionsOnly: false }
) => {
  const baseOptions = getAuthOptions();

  const googleClientId = process.env.GOOGLE_CLIENT_ID?.trim();
  const googleClientSecret = process.env.GOOGLE_CLIENT_SECRET?.trim();

  return betterAuth({
    ...baseOptions,
    database: authComponent.adapter(ctx),
    logger: {
      disabled: optionsOnly,
    },
    baseURL: siteUrl,
    trustedOrigins,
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
    plugins: [convex({ authConfig, options: baseOptions })],
  });
};

export const { getAuthUser } = authComponent.clientApi();
