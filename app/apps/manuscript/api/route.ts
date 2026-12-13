import { NextResponse } from "next/server";
import { getCrmMember, getServerSupabase } from "@/lib/supabase-server";
import { chatForDisplay } from "@/lib/manuscript-ai";
import { listSessions, missingTable, NO_TABLE, saveSession } from "@/lib/manuscript-sessions";
import { ensureFolder } from "@/lib/drive";

// Manuscript studio's saving (supabase/manuscript.sql). One POST per call, { action, ... }:
//   save   { book }  → saves the whole book (not its Claude chat)
//   delete { id }    → deletes the book and its chat
//   chat   { id }    → the Claude conversation about this book, as the page shows it
//   clear  { id, discard? } → starts a new conversation (the book stays as it is); discard also
//                       removes the chat's library entry if only the auto-save made it
//   saveSession { id, auto? } → saves the open chat to the book's library, with Claude's summary
//                       (auto: the every-minute auto-save, no summary, skipped if nothing changed)
//   sessions    { id } → the book's library: saved sessions, newest first (no transcripts)
//   coverFolder {}     → the Drive folder "Manuscript covers" (made if missing); cover files are
//                       then sent with Drive's own upload-url / commit / download-url (app/apps/drive/api)
// Only CRM members get past the check, and Row Level Security lets each one reach only their own books.
export const dynamic = "force-dynamic";
export const maxDuration = 300; // saveSession waits for Claude's summary

const MAX = 4_000_000; // characters per book
const ID = /^[A-Za-z0-9_-]{1,64}$/;
const fail = (error: string, status = 400) => NextResponse.json({ error }, { status });

export async function POST(request: Request) {
  const member = await getCrmMember();
  if (!member) return fail("You're logged out. Log in again", 401);
  let b: Record<string, unknown>;
  try { b = await request.json(); } catch { return fail("That request isn't readable"); }
  const supabase = await getServerSupabase();
  const books = () => supabase.from("manuscript_books");

  if (b.action === "save") {
    const book = b.book as Record<string, unknown> | null;
    if (!book || typeof book !== "object" || typeof book.id !== "string" || !ID.test(book.id) || !Array.isArray(book.chapters)) return fail("That book isn't readable");
    const data = { ...book, sample: false };
    if (JSON.stringify(data).length > MAX) return fail("This book is too big to save in one piece");
    const { error } = await books().upsert(
      { user_id: member.user.id, id: book.id, title: String(book.title ?? "").slice(0, 300), data },
      { onConflict: "user_id,id" },
    );
    return error ? fail(error.message, 500) : NextResponse.json({ ok: true });
  }

  if (b.action === "coverFolder") {
    try { return NextResponse.json({ id: await ensureFolder(supabase, "Manuscript covers") }); }
    catch (e) { return fail(e instanceof Error ? e.message : "Couldn't make the covers folder", 500); }
  }

  const id = typeof b.id === "string" && ID.test(b.id) ? b.id : null;
  if (!id) return fail("Which book?");

  if (b.action === "delete") {
    const { error } = await books().delete().eq("id", id);
    return error ? fail(error.message, 500) : NextResponse.json({ ok: true });
  }
  if (b.action === "chat") {
    const { data, error } = await books().select("chat").eq("id", id).maybeSingle();
    if (error) return fail(error.message, 500);
    return NextResponse.json({ messages: chatForDisplay(Array.isArray(data?.chat) ? data.chat : []) });
  }
  if (b.action === "clear") {
    if (b.discard === true) {
      const { data } = await books().select("session_id").eq("id", id).maybeSingle();
      if (data?.session_id) await supabase.from("manuscript_sessions").delete().eq("id", data.session_id).eq("auto", true);
    }
    let { error } = await books().update({ chat: [], session_id: null }).eq("id", id);
    // Before manuscript-sessions.sql has run there is no session_id column: clear the chat alone.
    if (missingTable(error)) ({ error } = await books().update({ chat: [] }).eq("id", id));
    return error ? fail(error.message, 500) : NextResponse.json({ ok: true });
  }
  if (b.action === "saveSession") {
    const r = await saveSession(supabase, member.user.id, id, b.auto === true);
    return r.error ? fail(r.error, r.error === NO_TABLE ? 503 : 400) : NextResponse.json({ session: r.session, unchanged: !!r.unchanged });
  }
  if (b.action === "sessions") {
    const { sessions, error } = await listSessions(supabase, id);
    if (missingTable(error)) return NextResponse.json({ sessions: [], setup: NO_TABLE });
    return error ? fail(error.message, 500) : NextResponse.json({ sessions });
  }
  return fail("Unknown action");
}
