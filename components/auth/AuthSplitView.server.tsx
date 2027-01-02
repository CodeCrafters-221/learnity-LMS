import { Suspense } from "react";
import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { api } from "@/convex/_generated/api";
import { isConvexAuthConfigured } from "@/lib/convex/config";
import { getConvexAuthNextServer } from "@/lib/convex/server";
import { isStaffRole } from "@/lib/core/rbac";
import { SESSION_COOKIE_NAME } from "@/lib/server/session";
import { verifySignedValue } from "@/lib/server/security";
import { AuthSplitViewClient } from "./AuthSplitView.client";

export default async function AuthSplitView({
  initialMode,
}: {
  initialMode: "register" | "login";
}) {
  let authenticated = false;

  if (isConvexAuthConfigured()) {
    const convexServer = getConvexAuthNextServer();
    if (convexServer) {
      try {
        authenticated = await convexServer.isAuthenticated();
      } catch {
        authenticated = false;
      }
    }
  } else {
    const cookieStore = await cookies();
    const rawLegacyCookie = cookieStore.get(SESSION_COOKIE_NAME)?.value;
    const legacyUid = verifySignedValue(rawLegacyCookie);
    authenticated = Boolean(legacyUid && legacyUid !== "guest");
  }

  if (authenticated) {
    let target: string | null = "/tableau-de-bord";
    if (isConvexAuthConfigured()) {
      target = null;
      const convexServer = getConvexAuthNextServer();
      if (convexServer) {
        try {
          const me = await convexServer.fetchAuthQuery(api.users.me, {});
          if (me) {
            if (isStaffRole(me.roleName)) {
              target = "/admin";
            } else if (me.onboardingCompleted === false) {
              target = "/onboarding";
            } else {
              target = "/tableau-de-bord";
            }
          }
        } catch {
          // Let client component resolve profile and redirect after auth hydration
        }
      }
    }
    if (target) {
      redirect(target);
    }
  }

  return (
    <Suspense fallback={null}>
      <AuthSplitViewClient initialMode={initialMode} />
    </Suspense>
  );
}
