import type { ReactNode } from "react";
import HomeownerSidebar from "./components/homeowner-sidebar";
import { HomeownerAccountProvider } from "./components/homeowner-account-provider";

export default function HomeownerLayout({ children }: { children: ReactNode }) {
  return (
    <HomeownerAccountProvider>
      <div className="min-h-screen bg-[#f7f7f7] lg:flex">
        <HomeownerSidebar />
        <div className="min-w-0 flex-1">{children}</div>
      </div>
    </HomeownerAccountProvider>
  );
}
