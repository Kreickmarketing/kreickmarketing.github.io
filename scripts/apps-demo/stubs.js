// Stand-ins for everything on clearmark.bz/apps that needs a server, for the demo artifact.
// All names and numbers here are made up.
const React = require("react");

exports.image = {
  __esModule: true,
  default: ({ fill, priority, sizes, src, style, ...rest }) =>
    React.createElement("img", { ...rest, src: String(src).replace(/^\//, ""), style: fill ? { position: "absolute", inset: 0, width: "100%", height: "100%", objectFit: "cover", ...style } : style }),
};
exports.fs = { __esModule: true, default: { readFileSync: () => window.__COLORS__ } };
exports.path = { __esModule: true, default: { join: (...p) => p.join("/") } };
exports.signup = { joinMailingList: async () => ({ error: "This is a demo, so sign-ups aren't saved." }) };
exports.link = { __esModule: true, default: ({ prefetch, ...rest }) => React.createElement("a", rest) };
exports.navigation = { redirect: () => {}, useRouter: () => ({ push: (h) => window.__go(h), refresh() {} }) };

const day = (n) => new Date(Date.now() - n * 864e5).toISOString();
const table = {
  manuscript_clients: [
    { user_id: "c1", name: "Sample Client", email: "client@example.com", active: true, created_at: day(12) },
    { user_id: "c2", name: "Second Sample", email: "author@example.com", active: false, created_at: day(40) },
  ],
  manuscript_books: [{ user_id: "c1", title: "A Sample Book", updated_at: day(2) }],
};
const query = (rows) => new Proxy({}, { get: (_, k) => (k === "then" ? (done) => done({ data: rows, error: null }) : () => query(rows)) });
const supabase = { from: (t) => query(table[t] || []) };

exports.server = { getCrmMember: async () => (window.__in ? { username: "andrew" } : null), getServerSupabase: async () => supabase };
exports.access = { isManuscriptClient: async () => false, getManuscriptUser: async () => ({ role: "admin", name: "andrew" }), getAdminSupabase: () => supabase };

exports.actions = {
  signIn: async () => { window.__in = true; window.__go("/apps"); return { error: "" }; },
  signOut: async () => { window.__in = false; window.__go("/apps/login"); },
  requestPasswordReset: async () => ({ error: "", sent: true }),
  updatePassword: async () => { window.__go("/apps"); return { error: "" }; },
};
const off = "This is a demo, so client logins aren't changed.";
exports.clientActions = { addClient: async () => ({ error: off }), changePassword: async () => ({ error: off }), setAccess: async () => window.__say(off) };

exports.studioQueries = {
  getSites: async () => [
    { id: "1", slug: "clearmark", name: "ClearMark", domain: "clearmark.bz", status: "live", settings: { thumbnail: "/studio-media/poppies.jpg" }, updated_at: day(3), pages: [{ count: 4 }] },
    { id: "2", slug: "kreick", name: "Kreick Marketing", domain: "kreickmarketing.com", status: "coming", settings: {}, updated_at: day(8), pages: [{ count: 9 }] },
  ],
  shortDate: (iso) => new Date(iso).toLocaleDateString("en-CA", { month: "short", day: "numeric", year: "numeric" }),
};

const product = (code, name, category, price, billing_type, description) => ({
  id: code, product_code: code, name, category, price_type: "Fixed", price, price_min: null, price_max: null,
  billing_type, payment_route: null, funnel_url: null, description, status: "Active", notes: "Sample entry",
});
exports.crmQueries = {
  getProducts: async () => [
    product("S-01", "Agency Systems", "Systems", 2500, "setup", "Pilot in three weeks, then a live cycle."),
    product("S-02", "Content System", "Systems", 125, "monthly", "AI content calendar and video scripts."),
    product("S-03", "Publishing System", "Systems", 1500, "project", "Book relaunch calendar and launch sprint."),
    product("E-01", "Working Interview", "Entry offer", 37, "one-time", "A fast proof-of-work build, money back."),
  ],
};
