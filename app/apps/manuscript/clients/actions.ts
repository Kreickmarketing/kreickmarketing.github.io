"use server";

import { revalidatePath } from "next/cache";
import { getServerSupabase } from "@/lib/supabase-server";
import { getAdminSupabase, getManuscriptUser } from "@/lib/manuscript-access";

// The admin's client list (/apps/manuscript/clients): make a client login with a password,
// change a client's password, and turn a client's access off or on. Admin only.
// Making and changing logins needs the service key (SUPABASE_SERVICE_ROLE_KEY in Vercel).

export type ClientState = { error: string; done?: string };

const NO_KEY = "One setup step first: add SUPABASE_SERVICE_ROLE_KEY in Vercel (see docs/project-status.md), then try again.";
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

async function adminOnly() {
  const who = await getManuscriptUser();
  return who?.role === "admin" ? who : null;
}

export async function addClient(_prev: ClientState, form: FormData): Promise<ClientState> {
  if (!(await adminOnly())) return { error: "Only the admin can add clients." };
  const name = String(form.get("name") ?? "").trim().slice(0, 200);
  const email = String(form.get("email") ?? "").trim().toLowerCase();
  const password = String(form.get("password") ?? "");
  if (!name) return { error: "Add the client's name." };
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) || email.length > 320) return { error: "That email doesn't look right." };
  if (password.length < 8) return { error: "Use a password of at least 8 characters." };
  const admin = getAdminSupabase();
  if (!admin) return { error: NO_KEY };

  // email_confirm: the login works straight away, with no confirmation email.
  const { data, error } = await admin.auth.admin.createUser({ email, password, email_confirm: true, user_metadata: { name } });
  if (error || !data.user) {
    return { error: /already|registered|exists/i.test(error?.message ?? "") ? "There's already a login with that email." : "Couldn't make the login: " + (error?.message ?? "unknown error") };
  }
  const supabase = await getServerSupabase();
  const { error: listError } = await supabase.from("manuscript_clients").insert({ user_id: data.user.id, name, email });
  if (listError) {
    await admin.auth.admin.deleteUser(data.user.id); // don't leave a login that can't get in
    return { error: "Couldn't add them to the client list: " + listError.message };
  }
  revalidatePath("/apps/manuscript/clients");
  return { error: "", done: `${name} can log in now at www.clearmark.bz/apps/manuscript with ${email} and the password you chose.` };
}

export async function changePassword(_prev: ClientState, form: FormData): Promise<ClientState> {
  if (!(await adminOnly())) return { error: "Only the admin can change passwords." };
  const id = String(form.get("id") ?? "");
  const password = String(form.get("password") ?? "");
  if (!UUID.test(id)) return { error: "Which client?" };
  if (password.length < 8) return { error: "Use at least 8 characters." };
  // Only clients' passwords change here, never a team member's.
  const supabase = await getServerSupabase();
  const { data: client } = await supabase.from("manuscript_clients").select("user_id").eq("user_id", id).maybeSingle();
  if (!client) return { error: "That isn't a client login." };
  const admin = getAdminSupabase();
  if (!admin) return { error: NO_KEY };
  const { error } = await admin.auth.admin.updateUserById(id, { password });
  return error ? { error: "Couldn't change it: " + error.message } : { error: "", done: "Password changed." };
}

// Off: they can't log in to Manuscript any more. Their books stay, and you can still open them.
export async function setAccess(form: FormData) {
  if (!(await adminOnly())) return;
  const id = String(form.get("id") ?? "");
  if (!UUID.test(id)) return;
  const supabase = await getServerSupabase();
  await supabase.from("manuscript_clients").update({ active: form.get("active") === "on" }).eq("user_id", id);
  revalidatePath("/apps/manuscript/clients");
}
