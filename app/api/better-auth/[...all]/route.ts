import { NextRequest, NextResponse } from "next/server";
import { toNextJsHandler } from "better-auth/next-js";
import { auth } from "@/lib/auth/server";
import { getConvexAuthNextServer } from "@/lib/convex/server";
import { checkRateLimit, getClientIp } from "@/lib/server/rate-limit";

const localHandler = toNextJsHandler(auth.handler);

async function proxyToConvexAuth(req: NextRequest, method: "GET" | "POST"): Promise<Response> {
  const convexServer = getConvexAuthNextServer();
  if (!convexServer) {
    return localHandler[method](req);
  }

  const body =
    method === "POST" ? await req.arrayBuffer().catch(() => undefined) : undefined;

  const forward = (targetUrl: string) =>
    convexServer.handler[method](
      new Request(targetUrl, {
        method,
        headers: req.headers,
        body: body && body.byteLength > 0 ? body : undefined,
      })
    );

  const response = await forward(req.url);

  // Backward-compatibility: if the deployed Convex backend still mounts Better Auth
  // at the default /api/auth basePath, transparently retry on /api/auth/*.
  if (response.status === 404) {
    const url = new URL(req.url);
    if (url.pathname.startsWith("/api/better-auth")) {
      url.pathname = url.pathname.replace(/^\/api\/better-auth/, "/api/auth");
      return forward(url.toString());
    }
  }

  return response;
}

export async function GET(req: NextRequest) {
  return proxyToConvexAuth(req, "GET");
}

export async function POST(req: NextRequest) {
  const rl = checkRateLimit(`better-auth:${getClientIp(req)}`, {
    max: 30,
    windowMs: 60_000,
  });
  if (!rl.allowed) {
    return NextResponse.json(
      { error: `Trop de tentatives d'authentification. Réessaie dans ${rl.retryAfterSeconds}s.` },
      { status: 429, headers: { "Retry-After": String(rl.retryAfterSeconds) } }
    );
  }
  return proxyToConvexAuth(req, "POST");
}
