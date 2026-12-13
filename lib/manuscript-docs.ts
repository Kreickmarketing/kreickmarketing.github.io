import { inflateRawSync } from "node:zlib";

// Manuscript chat: reads a Google Doc or Drive file the author links to, when it is shared as
// "Anyone with the link". Works for Google Docs, Word files (.docx) kept in Drive and plain
// text files. Only Google addresses built from the file's id are fetched, never the link itself.

const ID = /^[A-Za-z0-9_-]{20,}$/;
const PART = 80_000; // characters per read; longer files are read in parts

export function googleFileId(link: string) {
  try {
    const u = new URL(link.trim());
    if (!/(^|\.)google\.com$/.test(u.hostname)) return null;
    const m = u.pathname.match(/\/d\/([A-Za-z0-9_-]+)/);
    const id = m?.[1] ?? u.searchParams.get("id") ?? "";
    return ID.test(id) ? id : null;
  } catch {
    return null;
  }
}

const decode = (s: string) => s
  .replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&quot;/g, '"').replace(/&apos;/g, "'")
  .replace(/&#(\d+);/g, (_, n) => String.fromCodePoint(+n)).replace(/&#x([0-9a-f]+);/gi, (_, n) => String.fromCodePoint(parseInt(n, 16)))
  .replace(/&amp;/g, "&");

// The text of a .docx: unzip word/document.xml and read its paragraphs.
export function docxText(buf: Buffer) {
  let e = buf.length - 22;
  while (e >= 0 && buf.readUInt32LE(e) !== 0x06054b50) e--;
  if (e < 0) throw new Error("not a Word file");
  let p = buf.readUInt32LE(e + 16);
  for (let n = buf.readUInt16LE(e + 10); n > 0; n--) {
    const nl = buf.readUInt16LE(p + 28), xl = buf.readUInt16LE(p + 30), cl = buf.readUInt16LE(p + 32);
    if (buf.toString("utf8", p + 46, p + 46 + nl) === "word/document.xml") {
      const off = buf.readUInt32LE(p + 42), start = off + 30 + buf.readUInt16LE(off + 26) + buf.readUInt16LE(off + 28);
      const data = buf.subarray(start, start + buf.readUInt32LE(p + 20));
      const xml = (buf.readUInt16LE(p + 10) === 0 ? data : inflateRawSync(data)).toString("utf8");
      return xml.split(/<\/w:p>/).map((para) =>
        [...para.matchAll(/<w:t(?:\s[^>]*)?>([^<]*)<\/w:t>|<w:(tab|br|cr)\b[^>]*\/>/g)]
          .map((m) => (m[1] !== undefined ? decode(m[1]) : m[2] === "tab" ? "\t" : "\n")).join(""),
      ).join("\n").replace(/\n{3,}/g, "\n\n").trim();
    }
    p += 46 + nl + xl + cl;
  }
  throw new Error("no text found in the Word file");
}

const NOT_SHARED = "That file isn't shared publicly. Ask the author to set it to \"Anyone with the link\" in Google Drive (Share → General access), or to attach the file with the + button.";

async function get(url: string) {
  const r = await fetch(url, { redirect: "follow", signal: AbortSignal.timeout(30_000), headers: { "user-agent": "Mozilla/5.0 (Manuscript studio)" } });
  return { ok: r.ok, status: r.status, type: r.headers.get("content-type") ?? "", body: Buffer.from(await r.arrayBuffer()) };
}

// Text of the linked file, or a message saying why it can't be read.
async function fileText(id: string): Promise<{ text?: string; error?: string }> {
  // A Google Doc: Google turns it into plain text.
  const doc = await get(`https://docs.google.com/document/d/${id}/export?format=txt`).catch(() => null);
  if (doc?.ok && doc.type.startsWith("text/plain")) return { text: doc.body.toString("utf8").replace(/^﻿/, "") };
  // Any other file in Drive (a Word file, a text file…): the original download.
  const file = await get(`https://drive.google.com/uc?export=download&id=${id}`).catch(() => null);
  if (!file) return { error: "Google Drive didn't answer. Try again in a minute." };
  if (!file.ok) return { error: file.status === 404 ? "No file was found at that link." : NOT_SHARED };
  const b = file.body;
  if (b.subarray(0, 2).toString() === "PK") {
    try { return { text: docxText(b) }; } catch { return { error: "That file isn't a Word document Claude can read. Ask the author to attach it with the + button." }; }
  }
  if (b.subarray(0, 4).toString() === "%PDF") return { error: "That link is a PDF. Ask the author to attach it with the + button so Claude can read it." };
  if (file.type.startsWith("text/") && !file.type.startsWith("text/html")) return { text: b.toString("utf8") };
  return { error: NOT_SHARED };
}

const cache = new Map<string, string>(); // within one server instance, so reading part 2 doesn't download again

export async function readGoogleFile(link: string, part = 1) {
  const id = googleFileId(link);
  if (!id) return { result: "That isn't a Google Docs or Google Drive file link.", error: true };
  let text = cache.get(id);
  if (text === undefined) {
    const r = await fileText(id);
    if (r.error || r.text === undefined) return { result: r.error ?? NOT_SHARED, error: true };
    text = r.text;
    if (cache.size > 20) cache.clear();
    cache.set(id, text);
  }
  if (!text.trim()) return { result: "The file is empty.", error: true };
  const parts = Math.ceil(text.length / PART), p = Math.min(Math.max(1, Math.floor(part)), parts);
  const words = (text.match(/\S+/g) ?? []).length;
  return {
    result: `[Google file ${id}: ${words.toLocaleString("en-US")} words, part ${p} of ${parts}${p < parts ? `; call again with part ${p + 1} to read on` : ""}]\n\n${text.slice((p - 1) * PART, p * PART)}`,
    title: text.split("\n").find((l) => l.trim())?.trim().slice(0, 60) ?? "file",
  };
}
