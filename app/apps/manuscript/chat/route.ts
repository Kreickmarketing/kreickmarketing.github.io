import type Anthropic from "@anthropic-ai/sdk";
import { getCrmMember, getServerSupabase } from "@/lib/supabase-server";
import { attachmentBlocks, chat, currentSession, friendly, readStore, titleFrom, type Book } from "@/lib/manuscript-ai";
import { loadFile } from "@/lib/manuscript-files";

// The "Ask Claude" panel. POST { id, session?, message, viewing?, files? (Drive ids from ../api attach) }
// It continues the book's open conversation (or `session`, one of its saved conversations). → one JSON object per line:
//   { t: "text", d }     Claude's reply as it writes
//   { t: "tool", label } something Claude did ("Wrote chapter 2. The 4 a.m. Hour")
//   { t: "book", book }  the book after Claude's changes (only if it changed)
//   { t: "done" }  or  { t: "error", msg }
// The book and the conversation are saved after every turn, even when it stops on an error.
export const dynamic = "force-dynamic";
export const maxDuration = 300;

const ID = /^[A-Za-z0-9_-]{1,64}$/;

export async function POST(request: Request) {
  const member = await getCrmMember();
  if (!member) return Response.json({ error: "You're logged out. Log in again" }, { status: 401 });
  let b: Record<string, unknown>;
  try { b = await request.json(); } catch { return Response.json({ error: "That request isn't readable" }, { status: 400 }); }
  const id = typeof b.id === "string" && ID.test(b.id) ? b.id : null;
  const fileIds = Array.isArray(b.files) ? b.files.filter((f): f is string => typeof f === "string").slice(0, 10) : [];
  const text = (typeof b.message === "string" ? b.message.trim().slice(0, 100_000) : "") || (fileIds.length ? "I've attached these files." : "");
  if (!id || !text) return Response.json({ error: "Write a message first" }, { status: 400 });
  const viewing = typeof b.viewing === "string" ? b.viewing.replace(/[\]\n]/g, " ").slice(0, 300) : "";

  const supabase = await getServerSupabase();
  const { data: row, error } = await supabase.from("manuscript_books").select("data, chat").eq("id", id).maybeSingle();
  if (error || !row) return Response.json({ error: "Save the book first, then ask again" }, { status: 404 });
  const book = row.data as Book;
  book.chapters = Array.isArray(book.chapters) ? book.chapters : [];
  book.quotes = Array.isArray(book.quotes) ? book.quotes : [];
  book.record = Array.isArray(book.record) ? book.record : [];
  const store = readStore(row.chat);
  if (typeof b.session === "string" && store.sessions.some((x) => x.id === b.session)) store.current = b.session;
  const session = currentSession(store);
  const history = session.messages as Anthropic.Beta.BetaMessageParam[];
  const words = viewing ? `[Author is viewing: ${viewing}]\n${text}` : text;
  const load = (fileId: string) => loadFile(supabase, fileId);

  const enc = new TextEncoder();
  const body = new ReadableStream({
    async start(ctrl) {
      const send = (o: object) => { try { ctrl.enqueue(enc.encode(JSON.stringify(o) + "\n")); } catch { /* the page went away; keep working and save */ } };
      try {
        let message: Parameters<typeof chat>[2] = words;
        if (fileIds.length) {
          send({ t: "status", label: "Reading the files…" });
          const files = await Promise.all(fileIds.map(load));
          const missing = files.findIndex((f) => !f);
          if (missing >= 0) { send({ t: "error", msg: "One of the files isn't available any more. Attach it again." }); ctrl.close(); return; }
          message = [...(await attachmentBlocks(files.map((f) => f!))), { type: "text", text: words }];
        }
        const r = await chat(history, book, message, send, load);
        if (r.changed) book.updated = Date.now();
        if (!history.length) session.title = titleFrom(text);
        session.messages = r.history;
        session.updated = Date.now();
        const { error: saveError } = await supabase.from("manuscript_books")
          .update({ chat: store, ...(r.changed ? { data: book, title: String(book.title ?? "").slice(0, 300) } : {}) })
          .eq("id", id);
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
