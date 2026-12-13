import { NextResponse } from "next/server";
import { getCrmMember, getServerSupabase } from "@/lib/supabase-server";
import { deleteSession, newSession, readStore, storeForPage } from "@/lib/manuscript-ai";
import { DRIVE_BUCKET, MAX_FILE, UUID, cleanName, ensureFolder } from "@/lib/drive";
import { FOLDER, MAX_PDF, kindOf } from "@/lib/manuscript-files";

// Manuscript studio's saving (supabase/manuscript.sql). One POST per call, { action, ... }:
//   save   { book }  → saves the whole book (not its Claude chat)
//   delete { id }    → deletes the book and its chat
//   chat   { id, session? } → the book's saved Claude conversations, and the open one's messages
//                             (session: open that conversation instead)
//   new-chat    { id }          → starts a new conversation; the earlier ones stay saved
//   delete-chat { id, session } → deletes one conversation (the book stays as it is)
//   upload-url { name, size }              → a one-time link to send a file straight to Supabase
//   attach     { file, path, name, type, size } → records it in Drive's "Manuscript" folder; returns its id for the chat
// Files the chat takes: Word (.docx), PDF, and text or transcripts (.txt, .md, .vtt, .srt).
// Only CRM members get past the check, and Row Level Security lets each one reach only their own books.
export const dynamic = "force-dynamic";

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

  if (b.action === "upload-url") {
    const name = cleanName(b.name);
    const kind = name ? kindOf(name) : null;
    if (!name || !kind) return fail("Claude can read Word (.docx), PDF and text or transcript files (.txt, .md, .vtt, .srt). For an older .doc, open it in Word and save it as .docx.");
    const size = Number(b.size);
    const max = kind === "pdf" ? MAX_PDF : MAX_FILE;
    if (!(size > 0 && size <= max)) return fail(size > 0 ? `That file is too big (up to ${max / 1024 / 1024} MB)` : "That file is empty");
    const file = crypto.randomUUID();
    const path = `${new Date().toISOString().slice(0, 7)}/${file}`;
    const { data, error } = await supabase.storage.from(DRIVE_BUCKET).createSignedUploadUrl(path);
    if (error || !data) return fail(error?.message || "Couldn't start the upload", 500);
    return NextResponse.json({ file, path, uploadUrl: data.signedUrl });
  }
  if (b.action === "attach") {
    const file = typeof b.file === "string" && UUID.test(b.file) ? b.file : null;
    const path = typeof b.path === "string" ? b.path : "";
    const name = cleanName(b.name);
    if (!file || !name || !kindOf(name) || !new RegExp(`^\\d{4}-\\d{2}/${file}$`).test(path)) return fail("Which upload?");
    const { data: listed } = await supabase.storage.from(DRIVE_BUCKET).list(path.slice(0, 7), { search: file, limit: 1 });
    if (!listed?.length) return fail("The upload didn't arrive. Try again", 409);
    let folder: string | null;
    try { folder = await ensureFolder(supabase, FOLDER); } catch (e) { return fail(e instanceof Error ? e.message : "Couldn't make the Manuscript folder in Drive", 500); }
    const { error } = await supabase.from("drive_items").insert({
      id: file, parent_id: folder, kind: "file", name, mime: typeof b.type === "string" && b.type ? b.type.slice(0, 200) : "application/octet-stream",
      size: Math.max(0, Math.round(Number(b.size) || 0)), bucket: DRIVE_BUCKET, path, app: "manuscript", role: "attachment", updated_by: member.user.id,
    });
    return error ? fail(error.message, 500) : NextResponse.json({ id: file, name });
  }

  const id = typeof b.id === "string" && ID.test(b.id) ? b.id : null;
  if (!id) return fail("Which book?");

  if (b.action === "delete") {
    const { error } = await books().delete().eq("id", id);
    return error ? fail(error.message, 500) : NextResponse.json({ ok: true });
  }
  if (b.action === "chat" || b.action === "new-chat" || b.action === "delete-chat") {
    const { data, error } = await books().select("chat").eq("id", id).maybeSingle();
    if (error) return fail(error.message, 500);
    if (!data) return NextResponse.json(storeForPage(readStore([]))); // not saved yet: nothing to show
    const st = readStore(data.chat);
    const session = typeof b.session === "string" ? b.session : "";
    if (b.action === "chat" && st.sessions.some((x) => x.id === session)) st.current = session;
    if (b.action === "new-chat") newSession(st);
    if (b.action === "delete-chat") deleteSession(st, session);
    const { error: saveError } = await books().update({ chat: st }).eq("id", id);
    return saveError ? fail(saveError.message, 500) : NextResponse.json(storeForPage(st));
  }
  return fail("Unknown action");
}
