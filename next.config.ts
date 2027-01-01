import type { NextConfig } from "next";
import { KREICK_HOSTS } from "./lib/studio-sites";

// While the move from /clrcrm to /apps settles (Oct 2026) the redirects are temporary (307),
// so a rollback is safe. After a week with no problems, set this to true (308, permanent).
const permanent = false;

const nextConfig: NextConfig = {
  // The team apps moved from /clrcrm to /apps on Oct 21, 2026. Old addresses (bookmarks,
  // reset emails, copied CRM links) are forwarded with their path and query kept.
  // The old CRM's lead pages were retired on Oct 14, 2026; their addresses go to the new CRM.
  async redirects() {
    const retired = ["pipeline", "database", "funnel", "clients", "clients/:path*"];
    // Kreick Marketing moved from Framer to Studio on Nov 21, 2026: the old test address and the
    // Framer pages that folded into the home page forward to www.kreickmarketing.com.
    const kreick = [{ type: "host" as const, value: KREICK_HOSTS }];
    const kreickOld = ["/gigs", "/case_studies", "/home"];
    return [
      { source: "/:path*", has: [{ type: "host" as const, value: "new\\.kreickmarketing\\.com" }], destination: "https://www.kreickmarketing.com/:path*", permanent: true },
      ...kreickOld.map((p) => ({ source: p, has: kreick, destination: "/", permanent: true })),
      ...retired.map((p) => ({ source: `/clrcrm/crm/${p}`, destination: "/apps/crm", permanent })),
      { source: "/clrcrm", destination: "/apps/playbook", permanent },
      { source: "/clrcrm/:path+", destination: "/apps/:path+", permanent },
    ];
  },
  // The Kreick Marketing site (Oct 22, 2026): on a Kreick address every page comes from app/kreick-site,
  // so none of ClearMark's pages show there (except the shared /_next, /fonts and /studio-media files,
  // and Drive's public website files at /files).
  // On any other address that folder doesn't exist.
  async rewrites() {
    const kreick = [{ type: "host" as const, value: KREICK_HOSTS }];
    const socialStudio = process.env.SOCIAL_STUDIO_URL?.trim().replace(/\/+$/, "");
    return {
      beforeFiles: [
        { source: "/kreick-site/:path*", missing: kreick, destination: "/not-found" },
        // Order matters: each rule sees the address the rules above it made. "/" goes last,
        // so the folder it adds isn't rewritten again.
        { source: "/:path((?!_next/|fonts/|studio-media/|files/).+)", has: kreick, destination: "/kreick-site/:path" },
        { source: "/", has: kreick, destination: "/kreick-site" },
      ],
      // Social Studio is its own Vercel project. SOCIAL_STUDIO_URL is its address; without it nothing is attached.
      // It is read when the site is built, so set it in Vercel before deploying.
      afterFiles: socialStudio ? [
        { source: "/apps/socialstudio", destination: `${socialStudio}/apps/socialstudio` },
        { source: "/apps/socialstudio/:path+", destination: `${socialStudio}/apps/socialstudio/:path+` },
      ] : [],
      fallback: [],
    };
  },
  // Craft app builds: the .wasm and .js names carry a content hash, so browsers can keep them for good
  // (FigCraft's wasm is 24 MB; this saves downloading it on every visit).
  async headers() {
    return [
      { source: "/apps/create/:craft/app/:file(.+\\.(?:wasm|js))", headers: [{ key: "Cache-Control", value: "public, max-age=31536000, immutable" }] },
      { source: "/apps/create/:craft/app/index.html", headers: [{ key: "Cache-Control", value: "no-cache" }] },
    ];
  },
  // The Studio builder route makes the build trace the whole project. Keep the Craft app builds
  // (24 MB+ each) out of the server functions; they're only ever served as static files.
  outputFileTracingExcludes: {
    "*": ["./public/apps/create/**"],
  },
  // The Studio builder and new CRM routes read their HTML source at run time; ship those files with them.
  outputFileTracingIncludes: {
    "/apps/studio/builder": ["./docs/prototypes/studio-builder/studio-builder.html", "./styles/*.css"],
    "/apps/crm": ["./docs/prototypes/crm/crm.html"],
    "/apps/manuscript": ["./docs/prototypes/manuscript/manuscript.html"],
    "/apps/daily": ["./docs/prototypes/daily/*"],
  },
};

export default nextConfig;
