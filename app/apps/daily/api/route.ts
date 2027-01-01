import { NextResponse } from "next/server";
import { getServerSupabase } from "@/lib/supabase-server";
import { getDaily } from "@/lib/daily";

// Daily's saving (supabase/daily.sql). One POST per call, { action, user, … }:
//   load   {}               → that person's days (newest 1000), goal and calibration
//   put    { date, id, item } → adds or changes one walk, meal or weight; item null deletes it
//   set    { key, value }   → saves the goal or the calibration
//   logout {}
// user must be in the logged-in person's household; Supabase's rules check the same thing.
export const dynamic = "force-dynamic";

const fail = (error: string, status = 400) => NextResponse.json({ error }, { status });
const plain = (v: unknown): v is Record<string, unknown> => typeof v === "object" && v !== null && !Array.isArray(v);

export async function POST(request: Request) {
  if (!request.headers.get("content-type")?.startsWith("application/json")) return fail("Refused", 415);
  const who = await getDaily();
  if (!who || who === "setup") return fail("You're logged out. Log in again", 401);
  const b: unknown = await request.json().catch(() => null);
  if (!plain(b)) return fail("That request isn't readable");
  const supabase = await getServerSupabase();
  if (b.action === "logout") {
    await supabase.auth.signOut({ scope: "local" });
    return NextResponse.json({ ok: true });
  }
  const user = who.people.find((p) => p.id === b.user)?.id;
  if (!user) return fail("Whose day is this?", 403);

  if (b.action === "load") {
    const [days, settings] = await Promise.all([
      supabase.from("daily_days").select("date, items").eq("user_id", user).order("date", { ascending: false }).limit(1000),
      supabase.from("daily_settings").select("key, value").eq("user_id", user).in("key", ["goal", "calibration"]),
    ]);
    if (days.error || settings.error) return fail("Couldn't load", 500);
    return NextResponse.json({
      days: Object.fromEntries(days.data.map((d) => [d.date, d.items])),
      set: Object.fromEntries(settings.data.map((s) => [s.key, s.value])),
    }, { headers: { "cache-control": "no-store" } });
  }
  if (b.action === "put") {
    const ok = typeof b.date === "string" && /^\d{4}-\d\d-\d\d$/.test(b.date) && typeof b.id === "string" && /^[a-z0-9]{1,40}$/.test(b.id)
      && (b.item === null || (plain(b.item) && JSON.stringify(b.item).length < 6000));
    if (!ok) return fail("That entry isn't readable");
    const { error } = await supabase.rpc("daily_put", { p_user: user, p_date: b.date, p_id: b.id, p_item: b.item });
    return error ? fail("Couldn't save", 500) : NextResponse.json({ ok: true });
  }
  if (b.action === "set") {
    if ((b.key !== "goal" && b.key !== "calibration") || !plain(b.value) || JSON.stringify(b.value).length > 4000) return fail("That setting isn't readable");
    const { error } = await supabase.from("daily_settings").upsert({ user_id: user, key: b.key, value: b.value, updated_at: new Date().toISOString() });
    return error ? fail("Couldn't save", 500) : NextResponse.json({ ok: true });
  }
  return fail("Unknown action");
}
