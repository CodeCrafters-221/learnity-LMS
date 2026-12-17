import test from 'node:test';
import assert from 'node:assert/strict';
import {
  buildOAuthCallbackUrl,
  isConfiguredSecret,
  isGoogleOAuthConfigured,
  resolveAuthProviderMode,
} from './auth-config';

test('isConfiguredSecret rejects empty and placeholder values', () => {
  assert.equal(isConfiguredSecret(undefined), false);
  assert.equal(isConfiguredSecret(''), false);
  assert.equal(isConfiguredSecret('   '), false);
  assert.equal(isConfiguredSecret('MY_GEMINI_API_KEY'), false);
  assert.equal(isConfiguredSecret('YOUR_OAUTH_SECRET'), false);
  assert.equal(isConfiguredSecret('https://example.com/callback'), false);
  assert.equal(isConfiguredSecret('GOCSPX-real-secret-value'), true);
});

test('resolveAuthProviderMode prioritizes google_oauth then demo', () => {
  assert.equal(resolveAuthProviderMode({}), 'demo');

  assert.equal(
    resolveAuthProviderMode({
      GOOGLE_CLIENT_ID: '12345.apps.googleusercontent.com',
      GOOGLE_CLIENT_SECRET: 'GOCSPX-secret',
    }),
    'google_oauth'
  );
});

test('isGoogleOAuthConfigured enforces both client id and secret', () => {
  assert.equal(
    isGoogleOAuthConfigured({
      GOOGLE_CLIENT_ID: 'client-id',
    }),
    false
  );
  assert.equal(
    isGoogleOAuthConfigured({
      GOOGLE_CLIENT_ID: 'client-id',
      GOOGLE_CLIENT_SECRET: 'client-secret',
    }),
    true
  );
});

test('buildOAuthCallbackUrl strips trailing slashes and uses APP_URL safely', () => {
  assert.equal(
    buildOAuthCallbackUrl('https://ais-dev-demo.run.app/', 'http://localhost:3000'),
    'https://ais-dev-demo.run.app/auth/callback'
  );
  assert.equal(
    buildOAuthCallbackUrl('MY_APP_URL', 'http://localhost:3000/'),
    'http://localhost:3000/auth/callback'
  );
  assert.equal(buildOAuthCallbackUrl('', ''), '/auth/callback');
});
