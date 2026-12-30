// The demo artifact's shell: one address per screen (#studio, #drive …), showing the
// real page components from app/apps.
import { createRoot } from "react-dom/client";
import { useEffect, useRef } from "react";
import LoginPage from "@/app/apps/login/page";
import ForgotPage from "@/app/apps/forgot/page";
import AppsHome from "@/app/apps/page";
import StudioLayout from "@/app/apps/studio/layout";
import MySites from "@/app/apps/studio/page";
import Templates from "@/app/apps/studio/templates/page";
import ProductsPage from "@/app/apps/crm/products/page";
import PlaybookPage from "@/app/apps/playbook/page";
import InterviewPage from "@/app/apps/interview/page";
import CreatePage from "@/app/apps/create/page";
import FigcraftWorkspace from "@/app/apps/create/figcraft/FigcraftWorkspace";
import DrivePage from "@/app/apps/drive/page";
import ClientsPage from "@/app/apps/manuscript/clients/page";
import CrmShell from "@/app/apps/CrmShell";
import DesignSystemPage from "@/app/design-system/page";

const win = window as any;
const q = (o: Record<string, string>) => Promise.resolve(o);
const frame = (src: string, title: string) => <iframe className="demo-full" src={src} title={title} />;
const STUDIO = ["base", "crm", "studio"];

// Artifacts that aren't part of /apps. "/apps/x-…" are copies kept inside the demo artifact
// (santiago.html, full-throttle/, ai-work.html and public-crm.html, added to it once; the build
// doesn't make them). The Kreick templates page is rebuilt from the repo each time.
const MORE = [
  ["Design system", "/apps/design-system", "The live page plus components"],
  ["Santiago", "/apps/x-santiago", "Copy inside this app"],
  ["Full Throttle", "/apps/x-full-throttle", "Copy inside this app"],
  ["Andrew K AI Work", "/apps/x-ai-work", "Copy inside this app"],
  ["Clearmark CRM (public)", "/apps/x-public-crm", "Copy with sample data"],
  ["Kreick Marketing templates", "/apps/x-kreick-templates", "View-only copy"],
  ["ClearMark Studio templates canvas", "https://claude.ai/artifact/4SAJ91HAWLnyKJBSLAYmpM", "Opens the original"],
];

function More() {
  return (
    <div className="studio">
      <div className="studio-app" style={{ minHeight: 0 }}>
        <div className="studio-page demo-more">
          <div className="studio-head"><p className="studio-kicker">Not part of /apps</p><h1>Other artifacts</h1></div>
          <ul className="studio-sites">
            {MORE.map(([name, url, note]) => (
              <li key={url}>
                <a href={url} {...(url.startsWith("http") ? { target: "_blank", rel: "noopener noreferrer" } : {})} className="studio-site">
                  <div className="studio-thumb"><span className="studio-thumb-letter" aria-hidden="true">{name[0]}</span></div>
                  <div className="studio-site-body"><h2>{name}</h2><p className="studio-meta">{note}</p></div>
                </a>
              </li>
            ))}
          </ul>
        </div>
      </div>
    </div>
  );
}

// A copied page fills the screen, with a button back to the launcher.
const extra = (src: string, title: string) => (
  <>
    {frame(src, title)}
    <a href="/apps" className="demo-note" style={{ textDecoration: "none" }}>Back to all apps</a>
  </>
);

type Route = { css: string[]; view: (sp: Record<string, string>) => Promise<React.ReactNode> | React.ReactNode };
const ROUTES: Record<string, Route> = {
  "/apps/login": { css: ["base", "crm"], view: () => LoginPage({ searchParams: q({}) as any }) },
  "/apps/forgot": { css: ["base", "crm"], view: () => ForgotPage({ searchParams: q({}) as any }) },
  "/apps": { css: STUDIO, view: async () => <>{await AppsHome()}<More /></> },
  "/apps/studio": { css: STUDIO, view: async () => StudioLayout({ children: await MySites() }) },
  "/apps/studio/templates": { css: [...STUDIO, "km"], view: async (sp) => StudioLayout({ children: await Templates({ searchParams: q(sp) as any }) }) },
  "/apps/studio/builder": { css: ["base"], view: (sp) => frame(sp.site === "kreick" ? "builder-kreick.html" : "builder-clearmark.html", "Studio builder") },
  "/apps/crm": { css: ["base"], view: () => frame("crm.html", "CRM") },
  "/apps/crm/products": {
    css: ["base", "crm", "crmpages"],
    view: async () => <CrmShell current="products" username="andrew">{await ProductsPage()}</CrmShell>,
  },
  "/apps/playbook": { css: ["base", "crm"], view: () => PlaybookPage() },
  "/apps/interview": { css: ["base", "crm", "crmpages", "interview"], view: () => InterviewPage() },
  "/apps/create": { css: [...STUDIO, "create"], view: () => CreatePage() },
  "/apps/create/figcraft": { css: ["base", "create"], view: () => <FigcraftWorkspace /> },
  "/apps/drive": { css: [...STUDIO, "drive"], view: () => DrivePage({ searchParams: q({}) as any }) },
  "/apps/manuscript": { css: ["base"], view: () => frame("manuscript.html", "Manuscript") },
  // clearmark.bz/design-system, followed by the components from the Claude design system
  // (ds-components.html, added to the artifact once like the other copies).
  "/apps/design-system": {
    css: ["base", "ds"],
    view: () => (
      <>
        <style>{win.__PARTS__}</style>
        {DesignSystemPage()}
        <iframe src="ds-components.html" title="Components" style={{ display: "block", width: "100%", height: "85vh", border: 0 }} />
        <a href="/apps" className="demo-note" style={{ textDecoration: "none" }}>Back to all apps</a>
      </>
    ),
  },
  "/apps/x-santiago": { css: ["base"], view: () => extra("santiago.html", "Santiago") },
  "/apps/x-full-throttle": { css: ["base"], view: () => extra("full-throttle/index.html", "Full Throttle") },
  "/apps/x-ai-work": { css: ["base"], view: () => extra("ai-work.html", "Andrew K AI Work") },
  "/apps/x-public-crm": { css: ["base"], view: () => extra("public-crm.html", "Clearmark CRM (public)") },
  "/apps/x-kreick-templates": { css: ["base"], view: () => extra("kreick-templates.html", "Kreick Marketing templates") },
  "/apps/manuscript/clients": { css: [...STUDIO, "clients"], view: () => ClientsPage() },
};

// "#studio-templates" is /apps/studio/templates: an artifact's address only keeps a plain #name.
const toHash = (p: string) => p.replace(/^\/apps\/?/, "").replace(/\//g, "-") || "home";
const fromHash = (h: string) => Object.keys(ROUTES).find((p) => toHash(p) === h);

const root = createRoot(document.getElementById("root")!);
let path = "", params: Record<string, string> = {}, turn = 0;

async function show() {
  const mine = ++turn, route = ROUTES[path];
  const view = await route.view(params);
  if (mine !== turn) return;
  document.getElementById("sheet")!.textContent = route.css.map((k) => win.__CSS__[k]).join("\n");
  root.render(
    <div key={path}>
      {view}
      {path === "/apps/login" && <p className="demo-note">Demo: type anything and press Log in. Nothing you type is checked, saved or sent.</p>}
    </div>,
  );
  window.scrollTo(0, 0);
}

win.__go = (href: string) => {
  const url = new URL(href, "https://demo.invalid/apps");
  const next = url.pathname.replace(/\/$/, "");
  if (!ROUTES[next]) return win.__say("That screen needs the live site.");
  if (next !== "/apps/login" && next !== "/apps/forgot") win.__in = true;
  if (next === "/apps/login") win.__in = false;
  path = next;
  params = Object.fromEntries(url.searchParams);
  try { location.hash = toHash(next); } catch {}
  show();
};

let timer: number;
win.__say = (text: string) => {
  let n = document.getElementById("demo-say");
  if (!n) { n = document.createElement("p"); n.id = "demo-say"; n.className = "demo-note"; n.setAttribute("role", "status"); document.body.append(n); }
  n.textContent = text;
  clearTimeout(timer);
  timer = window.setTimeout(() => n!.remove(), 3500);
};

addEventListener("click", (e) => {
  const a = (e.target as Element).closest?.("a[href]");
  if (!a) return;
  const href = a.getAttribute("href")!;
  if (href.startsWith("/apps")) { e.preventDefault(); win.__go(href); }
  else if (href.startsWith("#")) { e.preventDefault(); const el = document.getElementById(href.slice(1)); if (el instanceof HTMLDetailsElement) el.open = true; el?.scrollIntoView({ behavior: "smooth" }); }
  else if (href.startsWith("/")) { e.preventDefault(); win.__say("That page is on the live site."); }
}, true);
addEventListener("message", (e) => {
  const go = e.data?.demoGo;
  if (typeof go === "string" && go.startsWith("/apps")) win.__go(go);
});
addEventListener("hashchange", () => {
  const p = fromHash(location.hash.slice(1));
  if (p && p !== path) { path = p; params = {}; show(); }
});

// Drive runs on a small made-up folder tree that lasts until the page is closed.
let items: any[] = [];
let nextId = 1;
const make = (name: string, kind: "folder" | "file", parentId: string | null, extra: object = {}) => {
  const item = { id: String(nextId++), parentId, kind, name, mime: null, size: 0, app: null, role: null, publicFolder: false, updatedAt: new Date().toISOString(), website: false, previewUrl: null, ...extra };
  items.push(item);
  return item;
};
const fig = make("figcraft", "folder", null);
make("Exports", "folder", fig.id);
const sites = make("Websites", "folder", null);
const cm = make("ClearMark", "folder", sites.id, { publicFolder: true });
for (const [name, mime] of [["poppies.jpg", "image/jpeg"], ["bridge.jpg", "image/jpeg"], ["founder.webp", "image/webp"], ["flowers.jpg", "image/jpeg"]])
  make(name, "file", cm.id, { mime, size: 240000, website: true, previewUrl: `studio-media/${name}` });
make("Kreick Marketing", "folder", sites.id, { publicFolder: true });

function drive(b: any) {
  const trail = (id: string | null) => { const t: any[] = []; for (let f = items.find((i) => i.id === id); f; f = items.find((i) => i.id === f.parentId)) t.unshift(f); return t; };
  const sorted = (l: any[]) => l.sort((a, c) => c.kind.localeCompare(a.kind) * -1 || a.name.localeCompare(c.name));
  switch (b.action) {
    case "list": {
      const id = b.folder || null, t = trail(id);
      return { folder: id, path: t.map((f) => ({ id: f.id, name: f.name })), public: t.some((f) => f.publicFolder), items: sorted(items.filter((i) => i.parentId === id)) };
    }
    case "search": return { items: sorted(items.filter((i) => i.name.toLowerCase().includes(b.q.toLowerCase()))) };
    case "create-folder": return { id: make(b.name, "folder", b.parent || null).id };
    case "rename": items.find((i) => i.id === b.id).name = b.name; return {};
    case "move": items.forEach((i) => { if (b.ids.includes(i.id)) i.parentId = b.parent || null; }); return {};
    case "delete": items = items.filter((i) => !b.ids.includes(i.id)); return {};
    case "download-url": return { url: items.find((i) => i.id === b.id)?.previewUrl };
    case "public-link": return { url: "https://www.clearmark.bz/files/sample" };
    default: return null;
  }
}

const realFetch = window.fetch.bind(window);
const reply = (body: object, status = 200) => new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json" } });
window.fetch = async (url: any, opts?: any) => {
  if (!String(url).startsWith("/apps/")) return realFetch(url, opts);
  const b = JSON.parse(opts?.body || "{}");
  if (String(url).startsWith("/apps/drive/api")) { const r = drive(b); return r ? reply({ ok: true, ...r }) : reply({ error: "Uploads are off in this demo." }, 400); }
  if (b.action === "list") return reply({ ok: true, files: [] });
  return reply({ error: "This is a demo, so saving isn't connected." }, 400);
};

path = fromHash(location.hash.slice(1)) || "/apps/login";
win.__in = path !== "/apps/login" && path !== "/apps/forgot";
show();
