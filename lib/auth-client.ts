'use client';

import { createAuthClient } from 'better-auth/react';
import { convexClient } from '@convex-dev/better-auth/client/plugins';

export const authClient = createAuthClient({
  basePath: '/api/better-auth',
  plugins: [convexClient()],
});
