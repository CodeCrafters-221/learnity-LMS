/**
 * Cryptographic HMAC-SHA256 attestation for server-verified sandbox executions.
 * Uses the standard Web Crypto API (`crypto.subtle`) so it works identically
 * in Next.js (Node.js) and Convex (V8 isolate) runtimes.
 */

const ATTESTATION_MAX_AGE_MS = 5 * 60 * 1000; // 5 minutes

function getAttestationSecret(): string | null {
  if (typeof process === 'undefined' || !process.env) return null;
  const configured =
    process.env.SANDBOX_ATTESTATION_SECRET?.trim() ||
    process.env.AUTH_SESSION_SECRET?.trim() ||
    process.env.BETTER_AUTH_SECRET?.trim();
  if (configured && configured.length >= 16) {
    return configured;
  }
  return null;
}

async function computeHmacHex(payload: string, secret: string): Promise<string> {
  const encoder = new TextEncoder();
  const key = await globalThis.crypto.subtle.importKey(
    'raw',
    encoder.encode(secret),
    { name: 'HMAC', hash: 'SHA-256' },
    false,
    ['sign']
  );
  const sig = await globalThis.crypto.subtle.sign('HMAC', key, encoder.encode(payload));
  return Array.from(new Uint8Array(sig))
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('');
}

function timingSafeEqualHex(a: string, b: string): boolean {
  if (a.length !== b.length || a.length === 0) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i += 1) {
    diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  }
  return diff === 0;
}

export function buildExerciseAttestationPayload(params: {
  targetType: 'exercise' | 'challenge';
  targetSlug: string;
  passed: boolean;
  passedTests: number;
  totalTests: number;
  timestamp: number;
}): string {
  return `exercise:${params.targetType}:${params.targetSlug}:${params.passed ? '1' : '0'}:${Math.round(params.passedTests)}:${Math.round(params.totalTests)}:${params.timestamp}`;
}

export function buildProjectAttestationPayload(params: {
  projectSlug: string;
  allPassed: boolean;
  testsPassed: number;
  totalTests: number;
  timestamp: number;
}): string {
  return `project:${params.projectSlug}:${params.allPassed ? '1' : '0'}:${Math.round(params.testsPassed)}:${Math.round(params.totalTests)}:${params.timestamp}`;
}

export async function signSandboxAttestation(payloadBuilder: (timestamp: number) => string): Promise<string | null> {
  const secret = getAttestationSecret();
  if (!secret) return null;
  const timestamp = Date.now();
  const payload = payloadBuilder(timestamp);
  const sig = await computeHmacHex(payload, secret);
  return `${timestamp}.${sig}`;
}

export async function verifySandboxAttestation(
  token: string | undefined | null,
  payloadBuilder: (timestamp: number) => string,
  now = Date.now()
): Promise<boolean> {
  if (!token) return false;
  const secret = getAttestationSecret();
  if (!secret) return false;

  const dotIdx = token.indexOf('.');
  if (dotIdx <= 0) return false;

  const tsStr = token.slice(0, dotIdx);
  const sigHex = token.slice(dotIdx + 1);
  const timestamp = Number(tsStr);
  if (!Number.isFinite(timestamp) || timestamp <= 0) return false;
  if (Math.abs(now - timestamp) > ATTESTATION_MAX_AGE_MS) return false;

  const expectedHex = await computeHmacHex(payloadBuilder(timestamp), secret);
  return timingSafeEqualHex(sigHex, expectedHex);
}
