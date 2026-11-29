import type { ReactNode } from "react";
import { redirect } from "next/navigation";
import AdministratorSidebar from "../(components)/administrator-sidebar";
import { isAdminUser } from "../../lib/auth-role";
import { createSupabaseServerClient } from "../../lib/supabase-server";

export default async function AdminLayout({ children }: { children: ReactNode }) {
  const supabase = await createSupabaseServerClient();
  const { data: { user }, error } = await supabase.auth.getUser();

  if (error || !user) redirect("/");
  if (!isAdminUser(user)) redirect("/homeowner/overview");

  return (
    <div className="dashboard-shell flex h-dvh flex-col overflow-hidden bg-[#f9f9f9] lg:flex-row">
      <AdministratorSidebar />
      <div className="dashboard-scroll-area min-h-0 min-w-0 flex-1 overflow-y-auto overscroll-contain">{children}</div>
    </div>
  );
}
