import { Sidebar } from "@/components/agency/sidebar";
import { siteBodyFontClass } from "@/lib/landing/site-font-body";
import { cn } from "@/lib/utils";

/** CP-328 · the frame around every /agency page: glass sidebar, soft white page (.adm in app/globals.css). */
export function AdminFrame({ role, children }: { role: "agency_admin" | "agency_va"; children: React.ReactNode }) {
  return (
    <div className={cn("adm flex min-h-screen", siteBodyFontClass)}>
      <Sidebar role={role} />
      <main className="min-w-0 flex-1">{children}</main>
    </div>
  );
}
