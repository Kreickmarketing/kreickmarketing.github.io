import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { getServerSupabase } from "@/lib/supabase-server";
import { getAdminSupabase, getManuscriptUser } from "@/lib/manuscript-access";
import CrmShell from "../../CrmShell";
import ClientsAdmin, { type ClientRow } from "./ClientsAdmin";
import "../../clrcrm.css";
import "../../studio/studio.css";
import "./clients.css";

export const metadata: Metadata = {
  title: "Manuscript clients | ClearMark",
  robots: { index: false, follow: false },
};

// Manuscript clients (admin only): give a client a login and password, see their books,
// open them, change their password, or turn their access off. supabase/manuscript-clients.sql.
export default async function ClientsPage() {
  const who = await getManuscriptUser();
  if (!who) redirect("/apps/login?next=/apps/manuscript/clients");
  if (who.role !== "admin") redirect("/apps/manuscript");

  const supabase = await getServerSupabase();
  const { data: clients, error } = await supabase.from("manuscript_clients").select("user_id, name, email, active, created_at").order("created_at", { ascending: false });
  const ids = (clients ?? []).map((c) => c.user_id as string);
  const { data: books } = ids.length
    ? await supabase.from("manuscript_books").select("user_id, title, updated_at").in("user_id", ids).order("updated_at", { ascending: false })
    : { data: [] };

  const rows: ClientRow[] = (clients ?? []).map((c) => ({
    id: c.user_id as string,
    name: String(c.name),
    email: String(c.email),
    active: !!c.active,
    books: (books ?? []).filter((b) => b.user_id === c.user_id).map((b) => ({ title: String(b.title || "Untitled book"), updated: String(b.updated_at).slice(0, 10) })),
  }));

  return (
    <CrmShell current="apps" username={who.name} className="studio">
      <main className="studio-app">
        <div className="studio-page ms-clients">
          <div className="studio-head">
            <p className="studio-kicker">Manuscript · Admin</p>
            <h1>Clients</h1>
            <p className="text-md-normal">Each client logs in at www.clearmark.bz/apps/manuscript and sees only their own books. You see all of them. <a href="/apps/manuscript">Back to Manuscript</a></p>
          </div>
          {error && <p className="form-note-error text-sm-normal">The client list isn&apos;t set up yet: run supabase/manuscript-clients.sql in Supabase.</p>}
          {!getAdminSupabase() && <p className="form-note-error text-sm-normal">To make logins from here, add SUPABASE_SERVICE_ROLE_KEY in Vercel (one time).</p>}
          <ClientsAdmin clients={rows} />
        </div>
      </main>
    </CrmShell>
  );
}
