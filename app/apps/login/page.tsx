import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { getCrmMember } from "@/lib/supabase-server";
import { isManuscriptClient } from "@/lib/manuscript-access";
import { hasDaily } from "@/lib/daily";
import AuthCard from "../AuthCard";
import LoginForm from "./LoginForm";
import { safeNext } from "../next-path";
import "../clrcrm.css";

export const metadata: Metadata = {
  title: "Log in | ClearMark",
  robots: { index: false, follow: false },
};

export default async function LoginPage({ searchParams }: { searchParams: Promise<{ denied?: string; next?: string }> }) {
  const { denied, next } = await searchParams;
  const goTo = safeNext(next);
  if (await getCrmMember()) redirect(denied && goTo === "/apps/daily" ? "/apps" : goTo);
  // Clients have only Manuscript: a team page that turned them away lands them back there.
  if (await isManuscriptClient()) redirect("/apps/manuscript");
  // The same for someone who only has Daily.
  if (await hasDaily()) redirect("/apps/daily");
  return (
    <AuthCard title="Log in" kicker="Team and clients">
      {denied && (
        <p className="form-note-error text-sm-normal">This account doesn&apos;t have access. Log in with a team account.</p>
      )}
      <LoginForm next={goTo} />
    </AuthCard>
  );
}
