import { NextResponse } from "next/server";
import { getServerSupabase } from "@/lib/supabase-server";
import { getManuscriptUser, ownerFor } from "@/lib/manuscript-access";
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
//                       then sent with Drive's own upload-url / commit / download-url (app/apps/drive/api).
//                       Team only: clients can't reach Drive.
//   logout      {}     → logs out (the page then goes to the login page)
// Team members and clients reach only their own books; the admin may add owner (a user id) to work on
// anyone's (lib/manuscript-access.ts). Row Level Security in Supabase enforces the same rules.
// Every query names the owner, because two people can each have a book with the same id.
export const dynamic = "force-dynamic";
export const maxDuration = 300; // saveSession waits for Claude's summary

const MAX = 4_000_000; // characters per book
const ID = /^[A-Za-z0-9_-]{1,64}$/;
const fail = (error: string, status = 400) => NextResponse.json({ error }, { status });

export async function POST(request: Request) {
  const who = await getManuscriptUser();
  if (!who) return fail("You're logged out. Log in again", 401);
  let b: Record<string, unknown>;
  try { b = await request.json(); } catch { return fail("That request isn't readable"); }
  const supabase = await getServerSupabase();
  const owner = ownerFor(who, b.owner);
  const books = () => supabase.from("manuscript_books");

  if (b.action === "logout") {
    await supabase.auth.signOut();
    return NextResponse.json({ ok: true });
  }

  if (b.action === "save") {
    const book = b.book as Record<string, unknown> | null;
    if (!book || typeof book !== "object" || typeof book.id !== "string" || !ID.test(book.id) || !Array.isArray(book.chapters)) return fail("That book isn't readable");
    const data = { ...book, sample: false };
    if (JSON.stringify(data).length > MAX) return fail("This book is too big to save in one piece");
    const { error } = await books().upsert(
      { user_id: owner, id: book.id, title: String(book.title ?? "").slice(0, 300), data },
      { onConflict: "user_id,id" },
    );
    return error ? fail(error.message, 500) : NextResponse.json({ ok: true });
  }

  if (b.action === "coverFolder") {
    if (who.role === "client") return fail("Cover uploads aren't open for client accounts yet: the text cover still works", 403);
    try { return NextResponse.json({ id: await ensureFolder(supabase, "Manuscript covers") }); }
    catch (e) { return fail(e instanceof Error ? e.message : "Couldn't make the covers folder", 500); }
  }

  const id = typeof b.id === "string" && ID.test(b.id) ? b.id : null;
  if (!id) return fail("Which book?");

  if (b.action === "delete") {
    const { error } = await books().delete().eq("user_id", owner).eq("id", id);
    return error ? fail(error.message, 500) : NextResponse.json({ ok: true });
  }
  if (b.action === "chat") {
    const { data, error } = await books().select("chat").eq("user_id", owner).eq("id", id).maybeSingle();
    if (error) return fail(error.message, 500);
    return NextResponse.json({ messages: chatForDisplay(Array.isArray(data?.chat) ? data.chat : []) });
  }
  if (b.action === "clear") {
    if (b.discard === true) {
      const { data } = await books().select("session_id").eq("user_id", owner).eq("id", id).maybeSingle();
      if (data?.session_id) await supabase.from("manuscript_sessions").delete().eq("user_id", owner).eq("id", data.session_id).eq("auto", true);
    }
    let { error } = await books().update({ chat: [], session_id: null }).eq("user_id", owner).eq("id", id);
    // Before manuscript-sessions.sql has run there is no session_id column: clear the chat alone.
    if (missingTable(error)) ({ error } = await books().update({ chat: [] }).eq("user_id", owner).eq("id", id));
    return error ? fail(error.message, 500) : NextResponse.json({ ok: true });
  }
  if (b.action === "saveSession") {
    const r = await saveSession(supabase, owner, id, b.auto === true);
    return r.error ? fail(r.error, r.error === NO_TABLE ? 503 : 400) : NextResponse.json({ session: r.session, unchanged: !!r.unchanged });
  }
  if (b.action === "sessions") {
    const { sessions, error } = await listSessions(supabase, owner, id);
    if (missingTable(error)) return NextResponse.json({ sessions: [], setup: NO_TABLE });
    return error ? fail(error.message, 500) : NextResponse.json({ sessions });
  }
  return fail("Unknown action");
}
