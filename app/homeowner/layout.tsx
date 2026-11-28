import type { ReactNode } from "react";
import { redirect } from "next/navigation";
import HomeownerSidebar from "./components/homeowner-sidebar";
import { HomeownerAccountProvider } from "./components/homeowner-account-provider";
import { isAdminUser } from "../../lib/auth-role";
import { createSupabaseServerClient } from "../../lib/supabase-server";

export default async function HomeownerLayout({ children }: { children: ReactNode }) {
  const supabase = await createSupabaseServerClient();
  const { data: { user }, error } = await supabase.auth.getUser();

  if (error || !user) redirect("/");
  if (isAdminUser(user)) redirect("/admin/overview");

  return (
    <HomeownerAccountProvider>
      <div className="min-h-screen bg-[#f7f7f7] lg:flex">
        <HomeownerSidebar />
        <div className="min-w-0 flex-1">{children}</div>
      </div>
    </HomeownerAccountProvider>
  );
}
