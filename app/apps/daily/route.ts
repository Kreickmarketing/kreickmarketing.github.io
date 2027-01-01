import { readFile } from "node:fs/promises";
import path from "node:path";
import { NextResponse } from "next/server";
import { aiReady, getDaily } from "@/lib/daily";
import { getCrmMember } from "@/lib/supabase-server";

// Daily: steps, treadmill walks, meals and weight, made for a phone. Its source is one HTML file,
// docs/prototypes/daily/daily.html (from the Claude prototype). bridge.js connects that page to this
// site: saving goes through ./api (Supabase, supabase/daily.sql) and calorie estimates through ./ai.
// Only people on the daily_people list get in, whether or not they're on the team.
export const dynamic = "force-dynamic";

const DIR = path.join(process.cwd(), "docs/prototypes/daily");
const SETUP = "<!doctype html><meta name=viewport content='width=device-width'><title>Daily</title><body style='font:17px system-ui;padding:40px 22px'><h1>Daily isn’t ready yet</h1><p>Run supabase/daily.sql in Supabase, then reload this page.";

export async function GET(request: Request) {
  const who = await getDaily();
  const headers = { "content-type": "text/html; charset=utf-8", "cache-control": "no-store", "x-frame-options": "DENY" };
  if (who === "setup") return new NextResponse(SETUP, { status: 503, headers });
  if (!who) return NextResponse.redirect(new URL("/apps/login?denied=1&next=/apps/daily", request.url));
  // JSON inside a <script>: escape "<" so no saved text can close the tag.
  const json = JSON.stringify({ me: who.me, people: Object.fromEntries(who.people.map((p) => [p.id, p.name])), ai: aiReady(), team: (await getCrmMember()) !== null }).replace(/</g, "\\u003c");
  const [html, bridge] = await Promise.all([readFile(path.join(DIR, "daily.html"), "utf8"), readFile(path.join(DIR, "bridge.js"), "utf8")]);
  return new NextResponse(html.replace("<head>", () => `<head>\n<script>window.__DAILY__ = ${json};\n${bridge}</script>`), { headers });
}
