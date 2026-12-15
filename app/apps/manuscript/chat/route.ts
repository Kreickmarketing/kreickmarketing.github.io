import type Anthropic from "@anthropic-ai/sdk";
import { getServerSupabase } from "@/lib/supabase-server";
import { getManuscriptUser, ownerFor } from "@/lib/manuscript-access";
import { chat, friendly, FILE_TAG, type Book } from "@/lib/manuscript-ai";
import { libraryFor } from "@/lib/manuscript-sessions";

// The "Ask Claude" panel. POST { id, message, viewing?, files? }
// files: up to 10 of { name, kind: "image" | "pdf" | "text", type?, data } (image and pdf data in base64;
// the page shrinks pictures first; Vercel accepts about 4.5 MB per request). → one JSON object per line:
//   { t: "text", d }     Claude's reply as it writes
//   { t: "tool", label } something Claude did ("Wrote chapter 2. The 4 a.m. Hour")
//   { t: "book", book }  the book after Claude's changes (only if it changed)
//   { t: "done" }  or  { t: "error", msg }
// The book and the conversation are saved after every turn, even when it stops on an error.
export const dynamic = "force-dynamic";
export const maxDuration = 300;

const ID = /^[A-Za-z0-9_-]{1,64}$/;
const B64 = /^[A-Za-z0-9+/]+={0,2}$/;
const IMAGE_TYPES = ["image/jpeg", "image/png", "image/gif", "image/webp"] as const;

// The attached files as blocks for Claude: a "[File: name]" label, then the file itself.
function fileBlocks(raw: unknown): Anthropic.Beta.BetaContentBlockParam[] | string {
  if (raw === undefined) return [];
  if (!Array.isArray(raw) || raw.length > 10) return "Attach up to 10 files at a time";
  const out: Anthropic.Beta.BetaContentBlockParam[] = [];
  for (const f of raw) {
    if (!f || typeof f !== "object") return "One of the files isn't readable";
    const { name, kind, type, data } = f as Record<string, unknown>;
    const label = FILE_TAG + String(typeof name === "string" ? name : "file").replace(/[\]\n]/g, " ").slice(0, 200) + "]";
    if (typeof data !== "string" || !data) return "One of the files is empty";
    if (kind === "text") { out.push({ type: "text", text: label + "\n" + data.slice(0, 600_000) }); continue; }
    if (!B64.test(data)) return "One of the files isn't readable";
    if (kind === "pdf") {
      out.push({ type: "text", text: label }, { type: "document", source: { type: "base64", media_type: "application/pdf", data } });
    } else if (kind === "image" && IMAGE_TYPES.includes(type as (typeof IMAGE_TYPES)[number])) {
      out.push({ type: "text", text: label }, { type: "image", source: { type: "base64", media_type: type as (typeof IMAGE_TYPES)[number], data } });
    } else return "That kind of file can't be sent to Claude";
  }
  return out;
}

export async function POST(request: Request) {
  const who = await getManuscriptUser();
  if (!who) return Response.json({ error: "You're logged out. Log in again" }, { status: 401 });
  let b: Record<string, unknown>;
  try { b = await request.json(); } catch { return Response.json({ error: "That request isn't readable" }, { status: 400 }); }
  const id = typeof b.id === "string" && ID.test(b.id) ? b.id : null;
  const text = typeof b.message === "string" ? b.message.trim().slice(0, 100_000) : "";
  const files = fileBlocks(b.files);
  if (typeof files === "string") return Response.json({ error: files }, { status: 400 });
  if (!id || (!text && !files.length)) return Response.json({ error: "Write a message first" }, { status: 400 });
  const viewing = typeof b.viewing === "string" ? b.viewing.replace(/[\]\n]/g, " ").slice(0, 300) : "";

  // Whose book: your own, or for the admin, the owner the page names (lib/manuscript-access.ts).
  const owner = ownerFor(who, b.owner);
  const supabase = await getServerSupabase();
  const { data: row, error } = await supabase.from("manuscript_books").select("data, chat").eq("user_id", owner).eq("id", id).maybeSingle();
  if (error || !row) return Response.json({ error: "Save the book first, then ask again" }, { status: 404 });
  const book = row.data as Book;
  book.chapters = Array.isArray(book.chapters) ? book.chapters : [];
  book.quotes = Array.isArray(book.quotes) ? book.quotes : [];
  book.record = Array.isArray(book.record) ? book.record : [];
  const history = (Array.isArray(row.chat) ? row.chat : []) as Anthropic.Beta.BetaMessageParam[];
  const said = text || "(No message: see the attached files.)";
  const words = viewing ? `[Author is viewing: ${viewing}]\n${said}` : said;
  const message = files.length ? [...files, { type: "text" as const, text: words }] : words;

  const enc = new TextEncoder();
  const body = new ReadableStream({
    async start(ctrl) {
      const send = (o: object) => { try { ctrl.enqueue(enc.encode(JSON.stringify(o) + "\n")); } catch { /* the page went away; keep working and save */ } };
      try {
        const r = await chat(history, book, message, send, await libraryFor(supabase, owner, id));
        if (r.changed) book.updated = Date.now();
        const { error: saveError } = await supabase.from("manuscript_books")
          .update({ chat: r.history, ...(r.changed ? { data: book, title: String(book.title ?? "").slice(0, 300) } : {}) })
          .eq("user_id", owner).eq("id", id);
        if (saveError) throw new Error(saveError.message);
        if (r.changed) send({ t: "book", book });
        if (r.error) { console.error("Manuscript chat stopped:", r.error); send({ t: "error", msg: friendly(r.error) }); }
        else send({ t: "done" });
      } catch (e) {
        console.error("Manuscript chat failed:", e);
        send({ t: "error", msg: e instanceof Error && !("status" in e) ? "Couldn't save: " + e.message : friendly(e) });
      }
      try { ctrl.close(); } catch { /* already closed */ }
    },
  });
  return new Response(body, { headers: { "content-type": "application/x-ndjson; charset=utf-8", "cache-control": "no-store" } });
}
