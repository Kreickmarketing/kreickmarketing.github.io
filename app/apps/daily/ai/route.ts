import Anthropic from "@anthropic-ai/sdk";
import { getServerSupabase } from "@/lib/supabase-server";
import { aiReady, estimateMeal, getDaily } from "@/lib/daily";

// Calories for one meal: POST { image } (JPEG, base64, shrunk by the page) or { text }.
// Each estimate costs Anthropic credit, so a person gets up to 40 a day.
export const dynamic = "force-dynamic";
export const maxDuration = 120;

const LIMIT = 40;
const fail = (error: string, status: number) => Response.json({ error }, { status });

export async function POST(request: Request) {
  if (!request.headers.get("content-type")?.startsWith("application/json")) return fail("Refused", 415);
  const who = await getDaily();
  if (!who || who === "setup") return fail("You're logged out. Log in again", 401);
  if (!aiReady()) return fail("Estimates aren't set up yet. Type the calories in.", 503);
  const b = await request.json().catch(() => ({}));
  const image = typeof b?.image === "string" && /^[A-Za-z0-9+/]+=*$/.test(b.image) ? b.image : undefined;
  const text = typeof b?.text === "string" ? b.text.trim().slice(0, 400) : "";
  if (!image && !text) return fail("Add a photo or say what you had.", 400);

  const supabase = await getServerSupabase();
  const day = new Date().toISOString().slice(0, 10);
  const { data } = await supabase.from("daily_settings").select("value").eq("user_id", who.me).eq("key", "ai").maybeSingle();
  const used = data?.value?.day === day ? Number(data.value.n) || 0 : 0;
  if (used >= LIMIT) return fail("That's all the estimates for today. Type the calories in.", 429);
  const { error } = await supabase.from("daily_settings").upsert({ user_id: who.me, key: "ai", value: { day, n: used + 1 } });
  if (error) return fail("The estimate didn't work. Try again, or type the calories in.", 500);

  try {
    return Response.json(await estimateMeal({ image, text }));
  } catch (e) {
    console.error("Daily estimate failed:", e);
    if (e instanceof Anthropic.BadRequestError && image) return fail("That photo couldn't be read. Try another one, or type the calories in.", 400);
    return fail("The estimate didn't work. Try again, or type the calories in.", 502);
  }
}
