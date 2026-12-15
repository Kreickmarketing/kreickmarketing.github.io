import { getManuscriptUser } from "@/lib/manuscript-access";
import { ask, friendly } from "@/lib/manuscript-ai";

// The page's Claude buttons (outline, expansion guide, shape into prose, questions).
// POST { prompt, effort: "medium" | "high" } → one JSON object per line:
//   { t: "text", d }  as Claude writes,  then { t: "done" }  or  { t: "error", msg }.
export const dynamic = "force-dynamic";
export const maxDuration = 300;

export async function POST(request: Request) {
  const who = await getManuscriptUser();
  if (!who) return Response.json({ error: "You're logged out. Log in again" }, { status: 401 });
  let b: Record<string, unknown>;
  try { b = await request.json(); } catch { return Response.json({ error: "That request isn't readable" }, { status: 400 }); }
  const prompt = typeof b.prompt === "string" ? b.prompt : "";
  if (!prompt.trim() || prompt.length > 400_000) return Response.json({ error: "That request is empty or too long" }, { status: 400 });
  const effort = b.effort === "high" ? "high" : "medium";

  const enc = new TextEncoder();
  const body = new ReadableStream({
    async start(ctrl) {
      const send = (o: object) => ctrl.enqueue(enc.encode(JSON.stringify(o) + "\n"));
      try {
        await ask(prompt, effort, (d) => send({ t: "text", d }));
        send({ t: "done" });
      } catch (e) {
        console.error("Manuscript ask failed:", e);
        send({ t: "error", msg: friendly(e) });
      }
      ctrl.close();
    },
  });
  return new Response(body, { headers: { "content-type": "application/x-ndjson; charset=utf-8", "cache-control": "no-store" } });
}
