import { auth } from "@/lib/auth/server";
import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { AuthSplitViewClient } from "./AuthSplitView.client";

export default async function AuthSplitView({
  initialMode,
}: {
  initialMode: "register" | "login";
}) {
  const headersList = await headers();
  const session = await auth.api.getSession({
    headers: headersList,
  });

  if (session?.user) {
    redirect("/tableau-de-bord");
  }

  return <AuthSplitViewClient initialMode={initialMode} />;
}
