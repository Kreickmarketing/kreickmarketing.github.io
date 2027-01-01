---
name: studio-upgrades
description: Make changes to any app at clearmark.bz/apps (the launcher and login, Studio, CRM, Products, Playbook, Interview, Create/FigCraft, Drive, Manuscript, Social Studio) and to Studio's client site templates (ClearMark, Kreick Marketing, future client sites), check them, and put them live with /push-live. Use when Andrew types /studio-upgrades, asks for a change, fix or new feature in any of these apps, a new app card, a template change or new template, or a new client site, from any folder.
---

# Clearmark apps and Studio upgrades

Andrew's team apps live at **clearmark.bz/apps**, behind one login. One of them is **Clearmark Studio**, his own website builder (like WordPress, but custom), where each client site has its own template set. This skill knows where everything is and how changes go live, so it works from any chat.

## Talking to Andrew
- He has some coding experience and is learning Claude Code. Keep it short and plain.
- When he must do something, say **one thing**, in one or two lines, with a command he can click Run on if needed.
- Never ask him to merge pull requests. Never open pull requests.

## Where it lives
- Code: `~/Developer/kreickmarketing.github.io` (GitHub `Kreickmarketing/kreickmarketing.github.io`, Next.js on Vercel project "clearmark", live at www.clearmark.bz). Work there on `main`, using absolute paths or `git -C`, whatever folder this chat was opened in.
- **Start up to date:** `git fetch origin main`, then `git merge --ff-only origin/main`, so you don't build on an old copy. If it won't fast-forward, stop and tell him.
- First read `docs/studio-plan.md` (the plan and a dated log of Studio changes) and `docs/project-status.md` (what's live, for every app).
- Never commit `README.md`: it clashes with `readme.md` on macOS and always looks changed.
- Supabase (logins, saved pages): don't change data, tables or settings unless Andrew asks.

## The apps
The cards on /apps come from `app/apps/apps-list.ts`. **Read it first**: if it lists an app that isn't below, find its code under `app/apps/` and add a row here.

| App | Address | Code |
| --- | --- | --- |
| Launcher and login | `/apps`, `/apps/login`, `/apps/forgot`, `/apps/reset` | `app/apps/page.tsx`, `apps-list.ts`, `actions.ts`, `CrmShell.tsx`; `proxy.ts` (who gets in) |
| Studio | `/apps/studio` | `app/apps/studio/` (details below) |
| CRM | `/apps/crm` | one HTML file `docs/prototypes/crm/crm.html`; `app/apps/crm/`, `lib/crm-v2.ts`, `lib/crm-ai.ts`, `lib/email.ts` |
| Products | `/apps/crm/products` | `app/apps/crm/products/` |
| Playbook | `/apps/playbook` | `app/apps/playbook/`, `app/apps/playbook-content.ts`, `PlaybookControls.tsx` |
| Interview | `/apps/interview` | `app/apps/interview/` |
| Create (FigCraft) | `/apps/create` | `app/apps/create/` (list in `craft-list.ts`); FigCraft's build is in `public/apps/create/figcraft/app/`, made from the fork `Kreickmarketing/figcraft`, branch `clearmark-web` (`VERSION.txt` says how to rebuild; don't hand-edit it) |
| Drive | `/apps/drive` | `app/apps/drive/`, `lib/drive.ts`, public file links `app/files/` |
| Manuscript | `/apps/manuscript` | one HTML file `docs/prototypes/manuscript/manuscript.html`; `app/apps/manuscript/`, `lib/manuscript-*.ts` |
| Daily | `/apps/daily` | one HTML file `docs/prototypes/daily/daily.html` + `bridge.js` (connects it to Supabase and Claude); `app/apps/daily/`, `lib/daily.ts`, `supabase/daily.sql`. Only people in `daily_people` see it |
| Social Studio | `/apps/socialstudio` | "Coming": to be a separate Vercel project, not built here yet (`docs/apps-url-migration-plan.md` section 6) |

- **Who can get in:** team members see every app. Manuscript client logins see only Manuscript and their own books; keep it that way when touching login, `proxy.ts` or Manuscript.
- **A new app:** a folder in `app/apps/`, a card in `apps-list.ts`, a row in this table.
- **Database:** SQL files are in `supabase/`. `docs/project-status.md` says which Supabase project each was run in; check before writing new SQL, ask Andrew before it's run, and turn on Row Level Security for every new table.

## Artifacts behind the apps
Claude artifacts some apps started from (matched Dec 29, 2026). **The repo is what's live**: changing an artifact doesn't change the app. Read one only when Andrew mentions it or wants a design brought over.

| App | Artifact | What it is |
| --- | --- | --- |
| Studio | https://claude.ai/artifact/ErVXjLTHdeD2tCbDRga3JP (ClearMark Studio Builder) | the builder prototype |
| Studio | the two template canvases, under "The sites" | template design |
| Studio (Kreick) | https://claude.ai/artifact/2yeY17WpNETVpjiraB9zUm (Andrew K AI Work, public) | source for the Kreick templates |
| CRM | https://claude.ai/artifact/7omMyg89EDXmAfd3qBHwfy (ClearMark CRM) | the CRM prototype |
| Manuscript | https://claude.ai/artifact/KdBo9pgpHUW8tqYZzW3JDj (Manuscript studio) | the prototype |
| Interview | https://claude.ai/artifact/2UaLS69xqFrg1cWCPKjD1M (Puffy Interview Drill) | the same drill as a standalone page |

No artifact found for the launcher and login, Products, Playbook, Create, Drive or Social Studio.
`Clearmark CRM` (https://claude.ai/artifact/1sFGYEMrhg7cAioUdKRNvK) is a separate, public page with its own data, not the source of `/apps/crm`.

## The builder
- `docs/prototypes/studio-builder/studio-builder.html` is the whole builder (one file). Served behind the login by `app/apps/studio/builder/route.ts` at `/apps/studio/builder?site=<slug>`; its API is `app/apps/studio/builder/api/`.
- Live pages are drawn by `lib/builder-site.ts` + `components/builder-site.css`. Change the builder and the live drawing together.
- Studio screens: `/apps/studio` (My Sites), `/apps/studio/templates` (browse templates, start pages).
- Every template has three layouts: **Desktop 1280, Tablet 768, Mobile 390** (breakpoints: tablet up to 1000px, phone up to 700px, as `@container` rules).

## The sites
| Site | Slug | Templates | Look | Canvas (Claude Design) |
| --- | --- | --- | --- | --- |
| ClearMark | `clearmark` | `TEMPLATES` in the builder; live in `lib/builder-site.ts` | `styles/*.css` (Saira, ClearMark colors) | https://claude.ai/artifact/4SAJ91HAWLnyKJBSLAYmpM (copy: `docs/prototypes/claude-design-templates/`) |
| Kreick Marketing | `kreick` | `km-*` in `lib/km-sections.ts` (templates, page templates, starting words, live drawing `drawKm`) + `KM_HTML` in the builder | `styles/brands/kreick.css` (under `.brand-km`, Barlow) | https://claude.ai/artifact/2QVUF1U7BcnCxZiwFAREQv (copy: `docs/prototypes/kreick-design-templates/`) |

- ClearMark template changes from the canvas: follow the repo's `/push-check` skill (`.claude/skills/push-check/SKILL.md`).
- Kreick changes: edit `lib/km-sections.ts` / `kreick.css` / `KM_HTML`, then `node scripts/sync-kreick.mjs` (copies into the builder, rebuilds the canvas boards).
- Kreick has no live address yet (Publish is off for it); its pages are built and saved in Studio.

## Adding a new client site
Follow the Kreick pattern: a `sites` row in Supabase (ask Andrew first), the slug in `lib/studio-sites.ts` (`BUILDER_SITES`), a brand stylesheet in `styles/brands/<client>.css` scoped to `.brand-<x>`, a templates file like `lib/km-sections.ts`, a sync script like `scripts/sync-kreick.mjs`, and a canvas. Log the decisions in `docs/studio-plan.md`.

## Checking a change (before it goes live)
1. `npx tsc --noEmit`, then `npx next build` (no `.env.local`? add `NEXT_PUBLIC_SUPABASE_URL=https://placeholder.supabase.co NEXT_PUBLIC_SUPABASE_ANON_KEY=placeholder` in front).
2. Look at it at desktop, tablet and phone widths, and test what changed. Studio builder: a static server on `docs/prototypes` (`studio-builder.html?site=kreick` for Kreick). CRM and Manuscript: their HTML files can be opened the same way, but saving and Claude features need the app and a login. Other apps: `npm run dev`. If a login stops you from checking something, tell Andrew what wasn't checked. Stop servers and remove any temporary files afterwards.
3. Add a dated entry (what changed, why, what's next) to `docs/studio-plan.md` for Studio, or `docs/project-status.md` for any other app, and commit on `main` in `~/Developer/kreickmarketing.github.io`.

## Going live (/push-live, or Andrew says "push live")
Andrew asking is his OK. Re-run step 1, then `git push origin HEAD:main` from that folder (his settings allow exactly that command). Vercel puts it on clearmark.bz in about 2 minutes; check the commit's Vercel status (`gh api repos/Kreickmarketing/kreickmarketing.github.io/commits/<sha>/status`) and tell him it's live. If the push is refused, give him that one command to click Run on.

## Ending a session (/end-session, or Andrew says "end session")
Use the `end-session` skill (it runs `session-wrap`). It doesn't push; going live is still `/push-live`.
