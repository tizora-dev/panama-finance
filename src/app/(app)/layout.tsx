import { cookies } from "next/headers";
import type { ReactNode } from "react";
import { signOut } from "@/app/login/actions";
import { AppShell } from "@/components/app-shell";
import { CompanyProvider } from "@/components/company-context";
import { requireSession } from "@/lib/auth";
import { COMPANY_COOKIE } from "@/lib/company-cookie";

/** Shared sidebar and header for every page that needs them. Only signed-in users get past here. */
export default async function AppLayout({ children }: { children: ReactNode }) {
  const session = await requireSession();

  if (session.companies.length === 0) {
    return (
      <main className="flex flex-1 items-center justify-center bg-slate-100 px-4 font-sans text-slate-900 dark:bg-slate-950 dark:text-slate-100">
        <div className="max-w-md rounded-2xl border border-slate-200 bg-white p-8 text-center shadow-sm dark:border-slate-800 dark:bg-slate-900">
          <h1 className="text-xl font-semibold">No company access</h1>
          <p className="mt-2 text-sm text-slate-500 dark:text-slate-400">
            {session.username} is not authorised for any company yet. Ask the owner to grant access.
          </p>
          <form action={signOut} className="mt-6">
            <button
              type="submit"
              className="rounded-lg bg-blue-600 px-4 py-2 text-sm font-medium text-white hover:bg-blue-700"
            >
              Sign out
            </button>
          </form>
        </div>
      </main>
    );
  }

  const remembered = (await cookies()).get(COMPANY_COOKIE)?.value;

  return (
    <CompanyProvider
      initialSlug={remembered}
      companies={session.companies.map(({ slug, name, role, permissions }) => ({
        slug,
        name,
        role,
        permissions,
      }))}
    >
      <AppShell userName={session.name} username={session.username}>
        {children}
      </AppShell>
    </CompanyProvider>
  );
}
