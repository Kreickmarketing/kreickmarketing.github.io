import { readFile } from "node:fs/promises";
import path from "node:path";
import { NextResponse } from "next/server";
import { getCrmMember, getServerSupabase } from "@/lib/supabase-server";
import { aiReady } from "@/lib/manuscript-ai";

// Manuscript studio: plan, write and expand books with Claude. Its source is one HTML file,
// docs/prototypes/manuscript/manuscript.html (from the Claude prototype
// https://claude.ai/artifact/KdBo9pgpHUW8tqYZzW3JDj). Here it is served behind the team login
// with the person's saved books (Supabase manuscript_books, supabase/manuscript.sql).
// It saves through ./api, asks Claude through ./ai and talks with Claude through ./chat.
export const dynamic = "force-dynamic";

const SOURCE = path.join(process.cwd(), "docs/prototypes/manuscript/manuscript.html");

export async function GET(request: Request) {
  const member = await getCrmMember();
  if (!member) return NextResponse.redirect(new URL("/apps/login?next=/apps/manuscript", request.url));
  const supabase = await getServerSupabase();
  const { data, error } = await supabase.from("manuscript_books").select("data").order("updated_at", { ascending: false });
  // JSON inside a <script>: escape "<" so no saved text can close the tag.
  const json = JSON.stringify({
    books: (data ?? []).map((r) => r.data),
    // The table is missing until supabase/manuscript.sql is run: the page says so instead of saving.
    dbError: error ? "Books can't be saved yet: run supabase/manuscript.sql in Supabase." : null,
    ai: aiReady(),
  }).replace(/</g, "\\u003c");
  const html = (await readFile(SOURCE, "utf8"))
    .replace("<head>", '<head><meta name="robots" content="noindex, nofollow">')
    .replace("<script>", `<script>window.__MS__ = ${json};</script>\n<script>`);
  return new NextResponse(html, { headers: { "content-type": "text/html; charset=utf-8", "cache-control": "no-store" } });
}
