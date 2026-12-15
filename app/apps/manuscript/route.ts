import { readFile } from "node:fs/promises";
import path from "node:path";
import { NextResponse } from "next/server";
import { getServerSupabase } from "@/lib/supabase-server";
import { getManuscriptUser, ownerFor } from "@/lib/manuscript-access";
import { aiReady } from "@/lib/manuscript-ai";

// Manuscript studio: plan, write and expand books with Claude. Its source is one HTML file,
// docs/prototypes/manuscript/manuscript.html (from the Claude prototype
// https://claude.ai/artifact/KdBo9pgpHUW8tqYZzW3JDj). Here it is served behind the login
// with the person's saved books (Supabase manuscript_books, supabase/manuscript.sql).
// It saves through ./api, asks Claude through ./ai and talks with Claude through ./chat.
// Team members and clients see their own books; the admin can open anyone's with ?as=<user id>
// (supabase/manuscript-clients.sql, lib/manuscript-access.ts, the client list at ./clients).
export const dynamic = "force-dynamic";

const SOURCE = path.join(process.cwd(), "docs/prototypes/manuscript/manuscript.html");

export async function GET(request: Request) {
  const who = await getManuscriptUser();
  if (!who) return NextResponse.redirect(new URL("/apps/login?next=/apps/manuscript", request.url));
  const owner = ownerFor(who, new URL(request.url).searchParams.get("as"));
  const supabase = await getServerSupabase();
  const { data, error } = await supabase.from("manuscript_books").select("data").eq("user_id", owner).order("updated_at", { ascending: false });

  // The admin's switcher: "My books" and every client, with whose books are open.
  let people: { id: string; name: string }[] = [];
  let ownerName = "";
  if (who.role === "admin") {
    const { data: clients } = await supabase.from("manuscript_clients").select("user_id, name, email").order("name");
    people = [{ id: who.user.id, name: "My books" }, ...(clients ?? []).map((c) => ({ id: c.user_id as string, name: String(c.name || c.email) }))];
    if (owner !== who.user.id) ownerName = people.find((p) => p.id === owner)?.name ?? "Another account";
  }

  // JSON inside a <script>: escape "<" so no saved text can close the tag.
  const json = JSON.stringify({
    books: (data ?? []).map((r) => r.data),
    // The table is missing until supabase/manuscript.sql is run: the page says so instead of saving.
    dbError: error ? "Books can't be saved yet: run supabase/manuscript.sql in Supabase." : null,
    ai: aiReady(),
    role: who.role,
    me: who.user.id,
    owner,
    ownerName,
    people,
  }).replace(/</g, "\\u003c");
  const html = (await readFile(SOURCE, "utf8"))
    .replace("<head>", '<head><meta name="robots" content="noindex, nofollow">')
    .replace("<script>", `<script>window.__MS__ = ${json};</script>\n<script>`);
  return new NextResponse(html, { headers: { "content-type": "text/html; charset=utf-8", "cache-control": "no-store" } });
}
