import mammoth from "mammoth";
import type { SupabaseClient } from "@supabase/supabase-js";
import { DRIVE_BUCKET, UUID } from "@/lib/drive";

// Files added to Manuscript studio's Claude chat: Word (.docx), PDF, and text or transcripts
// (.txt, .md, .vtt, .srt). They are kept in Drive, in the "Manuscript" folder (lib/drive.ts),
// and read here when Claude needs them.

export const FOLDER = "Manuscript";
export const MAX_PDF = 30 * 1024 * 1024; // what Claude reads in one request
export type FileKind = "pdf" | "docx" | "text";

export function kindOf(name: string): FileKind | null {
  const ext = name.toLowerCase().split(".").pop() ?? "";
  if (ext === "pdf") return "pdf";
  if (ext === "docx") return "docx";
  if (["txt", "md", "markdown", "vtt", "srt", "text"].includes(ext)) return "text";
  return null;
}

const decode = (s: string) => s
  .replace(/&nbsp;/g, " ").replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&quot;/g, '"')
  .replace(/&#39;/g, "'").replace(/&#(\d+);/g, (_, n) => String.fromCodePoint(Number(n))).replace(/&amp;/g, "&");

// Word's HTML (from mammoth) as plain text, headings marked "# " / "## " so chapters can be found.
function htmlToText(html: string) {
  return decode(html
    .replace(/<h([1-6])[^>]*>/g, (_, n) => "\n\n" + "#".repeat(Number(n)) + " ")
    .replace(/<\/h[1-6]>/g, "\n\n")
    .replace(/<li[^>]*>/g, "\n- ")
    .replace(/<br\s*\/?>/g, "\n")
    .replace(/<\/p>|<\/li>|<\/tr>/g, "\n\n")
    .replace(/<\/t[dh]>/g, "\t")
    .replace(/<[^>]+>/g, ""))
    .replace(/[ \t]+\n/g, "\n").replace(/\n{3,}/g, "\n\n").trim();
}

// Captions (.vtt, .srt): drop the numbering and timings, keep the words.
function cleanCaptions(text: string) {
  return text.split(/\r?\n/)
    .filter((l) => !/^WEBVTT/.test(l) && !/^\d+$/.test(l.trim()) && !/-->/.test(l) && !/^(NOTE|STYLE|REGION)\b/.test(l))
    .map((l) => l.replace(/<[^>]+>/g, "").trim())
    .join("\n").replace(/\n{3,}/g, "\n\n").trim();
}

export async function textOf(kind: FileKind, name: string, buf: Buffer) {
  if (kind === "docx") return htmlToText((await mammoth.convertToHtml({ buffer: buf })).value);
  const text = buf.toString("utf8").replace(/^﻿/, "");
  return /\.(vtt|srt)$/i.test(name) ? cleanCaptions(text) : text.replace(/\r\n/g, "\n").trim();
}

export const wordCount = (t: string) => (t.trim().match(/\S+/g) ?? []).length;

// Splits a manuscript into chapters at its headings ("# Title", or "Chapter 3…" lines).
// The level used is the highest one that appears at least twice; text before the first
// heading becomes "Front matter" when it has some length. No headings: one chapter.
export function splitChapters(text: string, fallbackTitle: string) {
  const lines = text.split("\n");
  const at = (re: RegExp) => lines.map((l, i) => (re.test(l) ? i : -1)).filter((i) => i >= 0);
  let marks: number[] = [];
  for (const re of [/^# \S/, /^## \S/, /^### \S/, /^\s*(chapter|part)\s+[\w-]+/i]) { marks = at(re); if (marks.length >= 2) break; }
  if (marks.length < 2) return [{ title: fallbackTitle, text: text.trim() }];
  const out: { title: string; text: string }[] = [];
  const front = lines.slice(0, marks[0]).join("\n").trim();
  if (wordCount(front) >= 40) out.push({ title: "Front matter", text: front });
  marks.forEach((m, i) => {
    const title = lines[m].replace(/^#+\s*/, "").trim().slice(0, 300) || `Chapter ${i + 1}`;
    out.push({ title, text: lines.slice(m + 1, marks[i + 1] ?? lines.length).join("\n").trim() });
  });
  return out;
}

// One Manuscript file from Drive, with its bytes.
export async function loadFile(supabase: SupabaseClient, id: string) {
  if (!UUID.test(id)) return null;
  const { data: item } = await supabase.from("drive_items").select("id, name, mime, size, bucket, path, app")
    .eq("id", id).eq("kind", "file").maybeSingle();
  if (!item || item.bucket !== DRIVE_BUCKET || item.app !== "manuscript" || !item.path) return null;
  const kind = kindOf(item.name as string);
  if (!kind) return null;
  const { data, error } = await supabase.storage.from(DRIVE_BUCKET).download(item.path as string);
  if (error || !data) return null;
  return { id, name: item.name as string, kind, buf: Buffer.from(await data.arrayBuffer()) };
}
