// Connects daily.html to clearmark.bz. The page was written for Claude's own storage, which it asks for
// with claude.use("db" | "user" | "sample"); here those same calls reach Supabase and Claude through
// /apps/daily/api and /apps/daily/ai. Without window.__DAILY__ (opening the file by itself) this isn't loaded.
{
  const D = window.__DAILY__, KEEP = {};
  const post = async (path, body, signal) => {
    const r = await fetch("/apps/daily/" + path, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body), signal });
    const out = await r.json().catch(() => ({}));
    if (r.status === 401) location.href = "/apps/login?next=/apps/daily";
    if (!r.ok) throw { code: "site", message: out.error || "That didn't work. Try again." };
    return out;
  };
  // One copy per person of what Supabase holds, refreshed when the page is opened again and every minute.
  const person = (id) => KEEP[id] ??= { data: null, subs: new Set(), busy: null, writes: 0 };
  const tell = (p) => p.subs.forEach((f) => f());
  const load = (id) => {
    const p = person(id);
    return p.busy ??= (async () => {
      const before = p.writes;
      try { const d = await post("api", { action: "load", user: id }); if (p.writes === before) { p.data = d; tell(p); } }
      finally { p.busy = null; }
    })();
  };
  const refresh = () => { if (!document.hidden) for (const id in KEEP) if (KEEP[id].subs.size) load(id).catch(() => {}); };
  document.addEventListener("visibilitychange", refresh);
  setInterval(refresh, 60000);

  const meta = { fromCache: false };
  const snap = (id, v) => ({ id, exists: v !== undefined, data: () => v, metadata: meta });
  const watch = (id, make, next, error) => {
    const p = person(id), f = () => p.data && next(make(p.data));
    p.subs.add(f);
    if (p.data) queueMicrotask(f);
    load(id).catch(() => { if (!p.data) setTimeout(() => p.subs.has(f) && load(id).catch(error ?? (() => {})), 4000); });
    return () => p.subs.delete(f);
  };
  // Paths the page uses: people/<id>/days/<date> and people/<id>/set/<goal|calibration>
  const doc = (path) => {
    const [, id, kind, key] = path.split("/"), p = person(id);
    const read = (d) => snap(key, kind === "days" ? (d.days[key] && { date: key, items: d.days[key] }) : d.set[key]);
    const write = async (v) => {
      if (kind === "set") { await post("api", { action: "set", user: id, key, value: v }); p.writes++; if (p.data) p.data.set[key] = v; }
      else for (const [item, value] of Object.entries(v.items)) {
        await post("api", { action: "put", user: id, date: key, id: item, item: value });
        p.writes++;
        if (p.data) p.data.days[key] = { ...p.data.days[key], [item]: value };
      }
      tell(p);
    };
    return { get: async () => { if (!p.data) await load(id); return read(p.data); }, set: write, update: write, onSnapshot: (n, e) => watch(id, read, n, e) };
  };
  const collection = (path) => {
    const id = path.split("/")[1], q = { orderBy: () => q, limit: () => q };
    q.onSnapshot = (n, e) => watch(id, (d) => ({ docs: Object.entries(d.days).map(([k, items]) => snap(k, { date: k, items })), metadata: meta }), n, e);
    return q;
  };

  // Photos are shrunk to 1280px here, which also keeps them under Vercel's upload limit.
  const shrink = async (blob) => {
    const url = URL.createObjectURL(blob);
    try {
      const img = new Image();
      img.src = url;
      await img.decode().catch(() => { throw { code: "site", message: "That photo couldn't be read. Try another one, or type the calories in." }; });
      const k = Math.min(1, 1280 / Math.max(img.naturalWidth, img.naturalHeight)), c = document.createElement("canvas");
      c.width = Math.round(img.naturalWidth * k); c.height = Math.round(img.naturalHeight * k);
      c.getContext("2d").drawImage(img, 0, 0, c.width, c.height);
      return c.toDataURL("image/jpeg", 0.85).split(",")[1];
    } finally { URL.revokeObjectURL(url); }
  };
  const sample = () => {};
  sample.limits = async () => ({ images: {} });
  sample.meal = async ({ image, text, signal }) => {
    const body = image ? { image: await shrink(image) } : { text };
    if (signal.aborted) throw { code: "cancelled" };
    return post("ai", body, signal).catch((e) => { throw signal.aborted ? { code: "cancelled" } : e; });
  };

  const parts = { db: { doc, collection }, user: { id: async () => D.me, canEdit: async () => true, isOwner: async () => false }, sample: D.ai ? sample : null };
  window.claude = { use: async (name) => parts[name] ?? null };
  D.logout = () => post("api", { action: "logout" }).finally(() => { location.href = "/apps/login?next=/apps/daily"; });
}
