# Clearmark Fullstack: project brief

## How to explain things to me
- My backend knowledge is basic to novice level.
- Use plain language and explain any jargon in-line, in a few words.
- Give one clear recommendation, and break tasks into small numbered steps.
- I have one hour a day for this project.

## Goal
- By Oct 14, 2026, clearmark.bz runs on this stack well enough to market: credibility pages, Calendly booking, a mailing-list form, and editing from my phone.
- clearmark.bz (ClearMark clients) and kreickmarketing.com (my portfolio for agencies hiring me) will share one backend but must look fully unrelated to visitors.
- ClearMark content comes from the ClearMark Brand Playbook. Never name Chevrolet or MediaMonks.

## Tech stack
- Next.js for the site and app code.
- GitHub stores the code.
- Supabase holds all data, logins and files.
- Vercel hosts the site for this sprint; Cirrus Hosting keeps the domains.
- Booking uses my existing Calendly link.

## Design rules
- Colors live in `styles/colors.css`. Use the named variables (e.g. `var(--midnight)`), never raw hex codes in components.
- Primaries: White, Clay Light (page background), Clay, Midnight (text, dark areas), Rogue Cherry (main action buttons), Tidal Azure.
- Neutral and secondary hex values marked "approx" are placeholders until the exact Figma values are added.
- Type rules live in `styles/typography.css`: Saira for headings, body and buttons (Courier Prime is no longer used for buttons, Oct 9, 2026). Use the `h1`-`h6`, `.tagline` and `.text-{size}-{weight}` classes rather than new font sizes.
- Buttons are pill shaped. Logo files are in `public/`.

## Rules
- Never put secret keys in the code; use environment variables (`.env.local`, see `.env.example`).
- Turn on Row Level Security for every Supabase table.
- Only work on the dev Supabase project unless I say otherwise.

## Putting changes live (Andrew, Oct 21, 2026)
- Work in this folder on `main`. Commit here; never open pull requests or ask Andrew to merge.
- Andrew types `/push-live` → run the checks and `git push origin HEAD:main`. Vercel puts it on clearmark.bz in about 2 minutes.
- Keep instructions to Andrew short: one thing to do, in plain words.

## Current work: Studio
- Before anything else in a new session, read `docs/project-status.md` (what's live, where things are, next moves) and `docs/studio-plan.md` (the Studio plan and build order).
- When I say "continue Studio" or "start Studio", pick up at the next unfinished step in `docs/studio-plan.md`.
- Update both files at the end of each session so the next one knows where we stopped.

<!-- BEGIN:nextjs-agent-rules -->

# This is NOT the Next.js you know

This version has breaking changes — APIs, conventions, and file structure may all differ from your training data. Read the relevant guide in `node_modules/next/dist/docs/` (resolved from this file's directory; in monorepos the `next` package may not be visible from the repo root) before writing any code. Heed deprecation notices.

This block is written and re-added by `next dev` — verify at `node_modules/next/dist/server/lib/generate-agent-files.js`. Removing it from a diff only re-creates the uncommitted change; committing it with your work keeps the tree clean.

<!-- END:nextjs-agent-rules -->
