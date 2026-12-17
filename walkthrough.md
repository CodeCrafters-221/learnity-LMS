# Security Summary

**Reviewed Files**: 22
**Issues Resolved**: 7

### Issues Resolved
| Area | File | Line | What Was Happening | Impact | Status | How It Was Fixed |
|---|---|---|---|---|---|---|
| Unauthenticated Admin Fallback | `app/api/admin/route.ts` | 17 | Admin API mutations fell back to the seeded admin account when no admin session was present. | High | Fixed | Enforced strict server-side `sessionUser?.role === 'admin'` verification, returning `401`/`403` for unauthorized callers, and added a first-run admin setup/passcode gate in `AdminShell`. |
| Unauthenticated Query Privilege Escalation | `app/api/state/route.ts` | 19 | `GET /api/state?ensureDemo=admin` switched the active session to the admin account without authentication. | High | Fixed | Removed `ensureDemo=admin` escalation completely; `/api/state` no longer elevates any caller to admin. |
| Unauthenticated Payment CSV Export | `app/api/admin/payments/export/route.ts` | 10 | Missing `!sessionUser` check allowed unauthenticated callers to download all customer payment records as CSV. | High | Fixed | Rejected unauthenticated and non-admin callers with `401`/`403` before generating CSV data. |
| Passwordless Login & Unsigned Session Cookies | `app/api/auth/route.ts`, `lib/server/session.ts` | 123, 12 | Email/password login accepted any 4+ character string and fell back to `store.users[0]`, while `learnity_uid` stored an unsigned user ID. | High | Fixed | Added per-user `scrypt` password hashing and `timingSafeEqual` verification, HMAC-SHA256 signed `HttpOnly` session cookies, and removed global `store.currentUserId` fallback. |
| Cross-User Payment Confirmation & Global PII Leak | `app/api/payments/route.ts`, `lib/server/session.ts` | 76, 102 | `confirm_webhook` allowed any user to confirm another user's payment, and `serializeClientState` returned `allUsers`, `payments`, and `auditLogs` to non-admins. | High | Fixed | Enforced payment ownership checks (`payment.userId === user.id \|\| user.role === 'admin'`) and scoped `payments`, `allUsers`, `allEntitlements`, `allReviews`, and `auditLogs` by role. |
| OAuth State & Popup Messaging Hardening | `app/api/auth/google/url/route.ts`, `app/auth/callback/route.ts` | 18, 17 | OAuth `state` was not verified against a browser-bound cookie, and popup callback HTML used wildcard `postMessage('*', ...)` without script escaping. | Medium | Fixed | Bound the OAuth `state` nonce to a signed `HttpOnly` cookie verified on callback, escaped HTML and inline JSON, and restricted `postMessage` to `window.location.origin`. |
| JSON-LD Script Tag Breakout & CSRF Origin Checks | `app/cours/[slug]/page.tsx`, `app/api/*/route.ts` | 168 | Course JSON-LD output and cookie-authenticated `POST` routes lacked `<` escaping and `Origin`/`Host` verification. | Medium | Fixed | Escaped `<` characters in JSON-LD serialization and added `verifySameOriginRequest` checks across mutating `POST` routes. |

### Safeguards Verified
| Area | File | How It's Protected |
|---|---|---|
| Convex & Server Validation | `convex/schema.ts`, `lib/server/store.ts` | Convex validators (`v.*`) and server-side store mutations enforce strict schema types without any external SQL or `database URI` connection strings. |
| Secrets & Credentials | `.env.example`, `lib/server/security.ts` | OAuth client secrets, optional payment secrets, and `ADMIN_ACCESS_PASSCODE` are read exclusively from server `process.env`; session signing uses an in-memory `crypto.randomBytes(32)` fallback when unset. |
| Password Storage | `lib/server/security.ts` | Passwords and claimed admin credentials are hashed with `crypto.scryptSync` and unique 16-byte salts, verified in constant time via `crypto.timingSafeEqual`. |

## PoC Verification

### Unauthenticated Admin Mutation & Escalation Blocked

#### Summary
| Field | Value |
|---|---|
| Issue Type | Missing Admin Sign-In & Role Check |
| Impact | High |
| Affected File | `app/api/admin/route.ts:33`, `app/api/state/route.ts:14` |
| Test Scenario | `POST /api/admin` with `{ "action": "grant_entitlement", "userId": "user_aminata" }` and `GET /api/state?ensureDemo=admin` sent without an admin session cookie. |

#### How It Was Fixed
Removed the `ensureDemo=admin` branch in `/api/state`, replaced the silent admin fallback in `/api/admin` with an explicit role check, and gated `/admin` behind a `scrypt`-verified passcode or first-run claim flow.

#### Step-by-Step Trace
| Step | What Happens in the Code | Outcome |
|---|---|---|
| 1 | Unauthenticated `POST /api/admin` enters `POST()` at `app/api/admin/route.ts:18` | Request enters handler |
| 2 | `getSessionUser(store)` validates the HMAC-signed `learnity_uid` cookie at `lib/server/session.ts:31` | Returns `null` |
| 3 | Guard at `app/api/admin/route.ts:33` checks `if (!sessionUser \|\| sessionUser.role !== 'admin')` | **Blocked with HTTP 401** |

#### Conclusion
**Fix Verified** - Neither `/api/admin` nor `/api/state` can be invoked with admin privileges unless a valid HMAC-signed admin session cookie is present.

---

### Passwordless Login & Unsigned Cookie Forgery Blocked

#### Summary
| Field | Value |
|---|---|
| Issue Type | Broken Authentication & Session Forgery |
| Impact | High |
| Affected File | `app/api/auth/route.ts:207`, `lib/server/session.ts:34` |
| Test Scenario | `POST /api/auth` with `{ "action": "login", "email": "unknown@example.com", "password": "test" }` and a forged cookie `learnity_uid=user_admin`. |

#### How It Was Fixed
Removed the `store.users[0]` fallback on unknown emails, enforced `scrypt` hash verification on login, and required valid HMAC-SHA256 signatures on `learnity_uid` cookies.

#### Step-by-Step Trace
| Step | What Happens in the Code | Outcome |
|---|---|---|
| 1 | Login request enters `app/api/auth/route.ts:207` | Looks up user by exact email |
| 2 | No matching user or invalid `scrypt` hash triggers guard at `app/api/auth/route.ts:218` | **Rejected with HTTP 401** |
| 3 | Forged cookie `learnity_uid=user_admin` enters `verifySignedValue()` at `lib/server/security.ts:48` | **Rejected (missing valid HMAC signature)** |

#### Conclusion
**Fix Verified** - Attackers cannot authenticate without valid credentials or forge a session cookie to impersonate another user or admin.

---

### Cross-User Payment Confirmation & Unauthenticated CSV Export Blocked

#### Summary
| Field | Value |
|---|---|
| Issue Type | Missing Ownership & Role Check |
| Impact | High |
| Affected File | `app/api/payments/route.ts:85`, `app/api/admin/payments/export/route.ts:10` |
| Test Scenario | Caller A posts `confirm_webhook` for Caller B's `paymentId`, or an unauthenticated client requests `GET /api/admin/payments/export`. |

#### How It Was Fixed
Verified `payment.userId === user.id || user.role === 'admin'` on payment webhook confirmation and fixed the null-session condition on the CSV export endpoint.

#### Step-by-Step Trace
| Step | What Happens in the Code | Outcome |
|---|---|---|
| 1 | `confirm_webhook` finds the target payment at `app/api/payments/route.ts:84` | Payment loaded |
| 2 | Ownership check at `app/api/payments/route.ts:85` compares `payment.userId !== user.id` | **Blocked with HTTP 403** |
| 3 | Unauthenticated `GET /api/admin/payments/export` hits `!sessionUser` at `app/api/admin/payments/export/route.ts:10` | **Blocked with HTTP 401** |

#### Conclusion
**Fix Verified** - Users can only confirm their own payments, and payment CSV exports are strictly restricted to authenticated administrators.
