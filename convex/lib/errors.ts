import { ConvexError } from 'convex/values';

export type LearnityErrorCode =
  | 'UNAUTHENTICATED'
  | 'FORBIDDEN'
  | 'NOT_FOUND'
  | 'VALIDATION_ERROR'
  | 'CONFLICT'
  | 'PAYMENT_REQUIRED'
  | 'WEBHOOK_UNAUTHORIZED'
  | 'ANTI_FRAUD_BLOCKED'
  | 'INTERNAL_ERROR';

export function throwAppError(
  code: LearnityErrorCode,
  message: string,
  details?: Record<string, string | number | boolean>
): never {
  throw new ConvexError({
    code,
    message,
    ...(details ?? {}),
  });
}
