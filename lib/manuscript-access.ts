import { createClient } from "@supabase/supabase-js";
import { getServerSupabase } from "@/lib/supabase-server";

// Who may use Manuscript (supabase/manuscript-clients.sql):
//   admin   a team member with crm_members.admin (Andrew): sees every book, his own and every client's
//   member  a team member: their own books
//   client  an active row in manuscript_clients: their own books, and only this app
// Row Level Security in Supabase enforces the same rules, so a mistake here can't leak a book.

export type ManuscriptUser = {
  user: { id: string; email?: string };
  role: "admin" | "member" | "client";
  name: string;
};

export async function getManuscriptUser(): Promise<ManuscriptUser | null> {
  const supabase = await getServerSupabase();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return null;
  const { data: member, error } = await supabase.from("crm_members").select("*").eq("user_id", user.id).maybeSingle();
  if (member && !error) return { user, role: member.admin === true ? "admin" : "member", name: String(member.username) };
  const { data: client } = await supabase.from("manuscript_clients").select("name, active").eq("user_id", user.id).maybeSingle();
  if (client?.active) return { user, role: "client", name: String(client.name || user.email || "") };
  return null;
}

// True when the logged-in person is an active client (not a team member). Used to send clients
// straight to Manuscript from the login page and the team pages.
export async function isManuscriptClient() {
  const who = await getManuscriptUser();
  return who?.role === "client";
}

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

// Whose books this request is about. Only the admin may name someone else (?as= on the page,
// "owner" in the page's requests); everyone else always gets their own.
export function ownerFor(who: ManuscriptUser, asked: unknown) {
  return who.role === "admin" && typeof asked === "string" && UUID.test(asked) ? asked : who.user.id;
}

// Supabase with the service key, for making and changing client logins. Server only, admin only.
// null until SUPABASE_SERVICE_ROLE_KEY is added in Vercel.
export function getAdminSupabase() {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!url || !key) return null;
  return createClient(url, key, { auth: { persistSession: false, autoRefreshToken: false } });
}
