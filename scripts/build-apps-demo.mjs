// Builds the "Clearmark Apps" demo artifact from the live code: the same screens as
// clearmark.bz/apps, with sample data and no real logins, saving or Claude calls.
//   node scripts/build-apps-demo.mjs <output folder>
// Then publish every file in that folder to the artifact (docs/project-status.md has the link).
import { cpSync, mkdirSync, readFileSync, writeFileSync, existsSync, rmSync } from "node:fs";
import { createRequire } from "node:module";
import path from "node:path";

const root = path.resolve(path.dirname(new URL(import.meta.url).pathname), "..");
const require = createRequire(path.join(root, "package.json"));
const ts = require("typescript");
const out = path.resolve(process.argv[2] || "apps-demo");
rmSync(out, { recursive: true, force: true });
mkdirSync(out, { recursive: true });

const read = (f) => readFileSync(path.join(root, f), "utf8");
const write = (f, s) => writeFileSync(path.join(out, f), s);
const copy = (from, to) => cpSync(path.join(root, from), path.join(out, to), { recursive: true });
// Site-root addresses become addresses inside the artifact.
const relative = (s) => s.replace(/(["'`(])\/(studio-media|fonts|vendor)\//g, "$1$2/").replace(/(["'`(])\/logo-white\.png/g, "$1logo-white.png");

/* ---------- the React screens ---------- */
const demo = "scripts/apps-demo";
const ALIAS = {
  "node:fs": `${demo}/stubs.js#fs`,
  "node:path": `${demo}/stubs.js#path`,
  "app/actions": `${demo}/stubs.js#signup`,
  "next/image": `${demo}/stubs.js#image`,
  "next/link": `${demo}/stubs.js#link`,
  "next/navigation": `${demo}/stubs.js#navigation`,
  "@/lib/supabase-server": `${demo}/stubs.js#server`,
  "@/lib/manuscript-access": `${demo}/stubs.js#access`,
  "app/apps/actions": `${demo}/stubs.js#actions`,
  "app/apps/manuscript/clients/actions": `${demo}/stubs.js#clientActions`,
  "app/apps/studio/queries": `${demo}/stubs.js#studioQueries`,
  "app/apps/crm/queries": `${demo}/stubs.js#crmQueries`,
};
const modules = {};
const exists = (p) => ["", ".ts", ".tsx", ".js", ".json", "/index.js", "/index.ts"].map((e) => p + e).find((f) => existsSync(f) && !f.endsWith("/") && path.extname(f));

function resolve(spec, from) {
  if (spec.endsWith(".css")) return null;
  if (ALIAS[spec]) return ALIAS[spec];
  if (spec.startsWith(".") || spec.startsWith("@/")) {
    const abs = spec.startsWith("@/") ? path.join(root, spec.slice(2)) : path.resolve(root, path.dirname(from), spec);
    const key = path.relative(root, abs);
    if (ALIAS[key]) return ALIAS[key];
    const file = exists(abs);
    if (!file) throw new Error(`${from}: can't find ${spec}`);
    return path.relative(root, file);
  }
  return path.relative(root, createRequire(path.resolve(root, from)).resolve(spec));
}

function add(id) {
  if (id in modules) return;
  const file = id.split("#")[0];
  modules[id] = "";
  let code = read(file);
  if (file.endsWith(".json")) { modules[id] = `module.exports=${code}`; return; }
  if (id.includes("#")) {
    const name = id.split("#")[1];
    add(`${demo}/stubs.js`);
    modules[id] = `module.exports=require(${JSON.stringify(`${demo}/stubs.js`)}).${name};`;
    return;
  }
  if (!file.startsWith("node_modules")) {
    // FigCraft's frame and its "back" button stay inside the artifact.
    code = relative(code).replace(`"/apps/create/figcraft/app/index.html"`, `"figcraft/index.html"`).replace(`location.href = "/apps/create"`, `window.__go("/apps/create")`);
    code = ts.transpileModule(code, { fileName: file, compilerOptions: { jsx: ts.JsxEmit.ReactJSX, module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2020, esModuleInterop: true } }).outputText;
  }
  modules[id] = code.replace(/\brequire\((["'])([^"']+)\1\)/g, (m, q, spec) => {
    const dep = resolve(spec, file);
    if (dep === null) return "{}";
    add(dep);
    return `require(${JSON.stringify(dep)})`;
  });
}
const entry = `${demo}/app.tsx`;
add(entry);

const bundle = `var process={env:{NODE_ENV:"production"},cwd:function(){return""}};(function(){var M={${Object.entries(modules)
  .map(([id, code]) => `${JSON.stringify(id)}:function(module,exports,require){${code}\n}`)
  .join(",\n")}},C={};function require(id){if(C[id])return C[id].exports;var m=C[id]={exports:{}};M[id](m,m.exports,require);return m.exports}require(${JSON.stringify(entry)})})();`;
write("app.js", bundle);

/* ---------- styles, one set per screen (the same files each page imports) ---------- */
const css = (f) => relative(read(f)).replace(/@import\s+["']([^"']+)["'];/g, (m, dep) => css(path.join(path.dirname(f), dep)));
const sheets = {
  base: "app/globals.css", crm: "app/apps/clrcrm.css", studio: "app/apps/studio/studio.css", crmpages: "app/apps/crm/crm.css",
  interview: "app/apps/interview/interview.css", drive: "app/apps/drive/drive.css", create: "app/apps/create/create.css",
  clients: "app/apps/manuscript/clients/clients.css", km: "styles/brands/kreick.css",
};
sheets.ds = "app/design-system/design-system.css";
const parts = ["card", "hero", "site-nav", "footer", "section-header", "credibility", "platforms"].map((n) => `components/${n}.css`);
write("styles.js", `window.__COLORS__=${JSON.stringify(read("styles/colors.css"))};window.__PARTS__=${JSON.stringify(parts.map(css).join("\n"))};window.__CSS__=${JSON.stringify(Object.fromEntries(Object.entries(sheets).map(([k, f]) => [k, css(f)])))};`);

write("index.html", read(`${demo}/index.html`));

/* ---------- the three one-file apps ---------- */
const shim = `<script>${read(`${demo}/frame-shim.js`)}</script>`;
const page = (source, before = "") => {
  let html = relative(read(source));
  html = html.replace(/^<!doctype html>/i, "").replace(/<head>/i, "<head>");
  return `<!doctype html>\n<meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">\n${shim}${before}\n${html}`;
};
write("crm.html", page("docs/prototypes/crm/crm.html"));
write("manuscript.html", page("docs/prototypes/manuscript/manuscript.html", `<script>window.__MS__={books:[],ai:true,role:"admin",me:"me",owner:"me",ownerName:"",people:[{id:"me",name:"My books"}]};</script>`));
const builder = (site) => page("docs/prototypes/studio-builder/studio-builder.html", `<script>window.__STUDIO_SITE__="${site}";</script>`);
write("builder-clearmark.html", builder("clearmark"));
write("builder-kreick.html", builder("kreick"));

// Kreick Marketing template boards, as scripts/sync-kreick.mjs draws them.
write("kreick-templates.html", relative(read("docs/prototypes/kreick-design-templates/preview.html")));

/* ---------- pictures, fonts, FigCraft ---------- */
copy("public/logo-white.png", "logo-white.png");
copy("public/studio-media", "studio-media");
copy("public/design-system", "design-system");
copy("docs/prototypes/studio-builder/media", "media");
copy("public/fonts", "fonts");
copy("public/vendor/jspdf-4.2.1.umd.min.js", "vendor/jspdf-4.2.1.umd.min.js");
for (const f of ["index.html", "figcraft-web-8ee4514eece319ff.js", "figcraft-web-63ec704cd025b8b8_bg.wasm"])
  copy(`public/apps/create/figcraft/app/${f}`, `figcraft/${f}`);
for (const f of ["LICENSE-MIT", "NOTICE"]) copy(`public/apps/create/figcraft/app/${f}`, `figcraft/${f}.txt`);

console.log(`Built ${Object.keys(modules).length} modules into ${out}`);
