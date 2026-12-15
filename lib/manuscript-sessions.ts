import type Anthropic from "@anthropic-ai/sdk";
import type { getServerSupabase } from "@/lib/supabase-server";
import { aiReady, ask, chatForDisplay, type Book, type Library } from "@/lib/manuscript-ai";

// Manuscript studio: each book's library of saved chat sessions (supabase/manuscript-sessions.sql).
// - saveSession(): "Save session" (and "Clear" → Yes). Claude writes a short summary; the
//   whole conversation is kept as plain text. Saving the same chat again updates its row.
// - libraryFor(): what the chat reads. The index (titles, dates, summaries) goes to Claude with
//   every message (the shallow look); search() and read() are its tools for the deep look.

type Db = Awaited<ReturnType<typeof getServerSupabase>>;
export type SessionRow = { id: string; title: string; summary: string; topics: string; messages: number; auto: boolean; created_at: string; updated_at: string };

const LIST = "id, title, summary, topics, messages, auto, created_at, updated_at";
const day = (t: string) => t.slice(0, 10);
export const NO_TABLE = "Saving sessions needs one more Supabase step: run supabase/manuscript-sessions.sql.";
export const missingTable = (e: { code?: string; message?: string } | null) =>
  !!e && (e.code === "42P01" || e.code === "42703" || e.code === "PGRST205" || /manuscript_sessions|session_id/.test(e.message ?? ""));

// The conversation as plain text: "Author: …" and "Claude: …", with files and actions noted.
export function transcriptText(history: Anthropic.Beta.BetaMessageParam[]) {
  return chatForDisplay(history).map((m) => {
    const who = m.role === "user" ? "Author" : "Claude";
    const files = m.files?.length ? `\n(Files: ${m.files.join(", ")})` : "";
    const did = m.tools.length ? `\n(Did: ${m.tools.join(", ")})` : "";
    return `${who}: ${m.text}${files}${did}`;
  }).join("\n\n");
}

// Claude's write-up of one session. Without Claude (or if it fails) a plain one is made instead.
function plainSummary(transcript: string) {
  const first = transcript.match(/^Author: (.*)$/m)?.[1] ?? "Chat";
  return { title: first.slice(0, 80), summary: transcript.slice(0, 600), topics: "" };
}
async function summarize(book: Book, transcript: string) {
  const plain = plainSummary(transcript);
  if (!aiReady()) return plain;
  const prompt = `This is a working session between an author and Claude about the book "${book.title || "Untitled"}". Write the entry for the book's library of past sessions, so a later session can tell at a glance what happened here and whether to open the full conversation.

Return only JSON: {"title": "…", "summary": "…", "topics": "…"}
- title: up to 8 words naming the main work done.
- summary: plain short lines starting with "- ": what was changed in the book (which chapters, details, quotes), decisions the author made, facts or research found (with sources if given), and open questions or next steps. Up to 12 lines. Keep names, numbers and chapter titles exact.
- topics: comma-separated keywords (people, places, chapters, themes) for searching.

<session>
${transcript.slice(-400_000)}
</session>`;
  try {
    const text = await ask(prompt, "medium", () => {});
    const j = JSON.parse(text.match(/\{[\s\S]*\}/)?.[0] ?? text) as Record<string, unknown>;
    const s = (k: string, n: number) => (typeof j[k] === "string" ? (j[k] as string).trim().slice(0, n) : "");
    return { title: s("title", 120) || plain.title, summary: s("summary", 4000) || plain.summary, topics: s("topics", 600) };
  } catch (e) {
    console.error("Manuscript session summary failed:", e);
    return plain;
  }
}

// userId is the book's owner: the admin can see everyone's, and two people can use the same book id.
export async function listSessions(db: Db, userId: string, bookId: string) {
  const { data, error } = await db.from("manuscript_sessions").select(LIST).eq("user_id", userId).eq("book_id", bookId).order("created_at", { ascending: false });
  return { sessions: (data ?? []) as SessionRow[], error };
}

// Saves the book's open chat to its library. Returns the saved row, or an error message.
// auto (the every-minute auto-save): keeps the conversation only, without asking Claude for a
// summary, and does nothing if the chat hasn't changed since the last save.
export async function saveSession(db: Db, userId: string, bookId: string, auto = false): Promise<{ session?: SessionRow; error?: string; unchanged?: boolean }> {
  const { data: row, error } = await db.from("manuscript_books").select("data, chat, session_id").eq("user_id", userId).eq("id", bookId).maybeSingle();
  if (missingTable(error)) return { error: NO_TABLE };
  if (error || !row) return { error: "Save the book first, then try again" };
  const history = (Array.isArray(row.chat) ? row.chat : []) as Anthropic.Beta.BetaMessageParam[];
  const transcript = transcriptText(history);
  if (!transcript.trim()) return { error: "There's nothing in this chat to save yet" };
  const messages = chatForDisplay(history).length;
  if (auto && row.session_id) {
    const { data: old, error: e } = await db.from("manuscript_sessions").select(LIST).eq("user_id", userId).eq("id", row.session_id).maybeSingle();
    if (e) return { error: missingTable(e) ? NO_TABLE : e.message };
    if (old && (old as SessionRow).messages === messages) return { session: old as SessionRow, unchanged: true };
    if (old) {
      const keep = (old as SessionRow).auto ? plainSummary(transcript) : {};
      const { data, error: u } = await db.from("manuscript_sessions").update({ ...keep, transcript, messages }).eq("user_id", userId).eq("id", row.session_id).select(LIST).maybeSingle();
      if (u) return { error: u.message };
      if (data) return { session: data as SessionRow };
    }
  }
  const fields = { ...(auto ? plainSummary(transcript) : await summarize(row.data as Book, transcript)), transcript, messages, auto };

  if (row.session_id) {
    const { data, error: e } = await db.from("manuscript_sessions").update(fields).eq("user_id", userId).eq("id", row.session_id).select(LIST).maybeSingle();
    if (e) return { error: missingTable(e) ? NO_TABLE : e.message };
    if (data) return { session: data as SessionRow };
    // Its row was deleted: save it as a new one below.
  }
  const { data, error: e } = await db.from("manuscript_sessions").insert({ ...fields, user_id: userId, book_id: bookId }).select(LIST).single();
  if (e || !data) return { error: missingTable(e) ? NO_TABLE : e?.message ?? "Couldn't save the session" };
  const { error: link } = await db.from("manuscript_books").update({ session_id: data.id }).eq("user_id", userId).eq("id", bookId);
  if (link) console.error("Manuscript session link failed:", link);
  return { session: data as SessionRow };
}

// What the chat reads about past sessions. null when the library isn't set up yet.
export async function libraryFor(db: Db, userId: string, bookId: string): Promise<Library | null> {
  const { sessions, error } = await listSessions(db, userId, bookId);
  if (error) { if (!missingTable(error)) console.error("Manuscript library failed:", error); return null; }

  let index = "Library of saved sessions for this book, newest first. Read this before searching; open a session only when you need more than its summary.\n";
  if (!sessions.length) index += "(No saved sessions yet.)";
  let shown = 0;
  for (const s of sessions) {
    const head = `\n## ${s.title || "Untitled session"} · saved ${day(s.updated_at)} · ${s.messages} messages · session_id ${s.id}\n`;
    const entry = s.auto ? head + "(Auto-saved; no summary yet. Its opening:)\n" + s.summary.slice(0, 300) + "\n" : head + `${s.topics ? "Topics: " + s.topics + "\n" : ""}${s.summary}\n`;
    if (index.length + entry.length > 24_000) break;
    index += entry; shown++;
  }
  if (shown < sessions.length) index += `\n(${sessions.length - shown} older sessions are not listed here: find them with search_sessions.)`;

  return {
    index,
    count: sessions.length,
    async search(query: string) {
      const words = [...new Set(query.toLowerCase().match(/[\p{L}\p{N}'-]{3,}/gu) ?? [])].slice(0, 12);
      if (!words.length) return "Give a few words to search for.";
      const { data, error: e } = await db.from("manuscript_sessions").select(LIST + ", transcript").eq("user_id", userId).eq("book_id", bookId);
      if (e) return "The library couldn't be read: " + e.message;
      const hits = ((data ?? []) as unknown as (SessionRow & { transcript: string })[]).map((s) => {
        const head = `${s.title}\n${s.topics}\n${s.summary}`.toLowerCase(), body = s.transcript.toLowerCase();
        let score = 0;
        const spots: number[] = [];
        for (const w of words) {
          if (head.includes(w)) score += 3;
          for (let i = body.indexOf(w), n = 0; i >= 0 && n < 20; i = body.indexOf(w, i + w.length), n++) { score++; if (spots.length < 3 && spots.every((p) => Math.abs(p - i) > 400)) spots.push(i); }
        }
        const snippets = spots.map((i) => "…" + s.transcript.slice(Math.max(0, i - 200), i + 200).replace(/\s+/g, " ") + "…");
        return { s, score, snippets };
      }).filter((h) => h.score > 0).sort((a, b) => b.score - a.score).slice(0, 5);
      if (!hits.length) return `No saved session mentions: ${words.join(", ")}.`;
      return hits.map(({ s, snippets }) => `## ${s.title} · saved ${day(s.updated_at)} · session_id ${s.id}\n${s.summary}${snippets.length ? "\nFrom the conversation:\n" + snippets.join("\n") : ""}`).join("\n\n");
    },
    async read(id: string, part: number) {
      const { data, error: e } = await db.from("manuscript_sessions").select("title, summary, transcript, updated_at").eq("user_id", userId).eq("book_id", bookId).eq("id", id).maybeSingle();
      if (e || !data) return { text: "No saved session has that session_id.", title: "" };
      const PART = 60_000, parts = Math.max(1, Math.ceil(data.transcript.length / PART)), p = Math.min(Math.max(1, part), parts);
      return {
        title: data.title,
        text: `# ${data.title} (saved ${day(data.updated_at)})\n${data.summary}\n\n--- Conversation, part ${p} of ${parts}${p < parts ? " (ask for part " + (p + 1) + " to read on)" : ""} ---\n${data.transcript.slice((p - 1) * PART, p * PART)}`,
      };
    },
  };
}
