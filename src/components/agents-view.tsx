"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { createAgent } from "@/app/(app)/agents/actions";
import { RoleAvatar } from "@/components/brand-logo";
import { MobileEmpty, MobileRecord, MobileRecordList } from "@/components/mobile-records";
import { PermissionChecklist } from "@/components/permission-checklist";
import { defaultAgentPermissions, type Permissions } from "@/lib/permissions";

export type AgentRow = {
  id: string;
  name: string;
  username: string;
  isActive: boolean;
  lastLogin: string;
  companies: { slug: string; name: string; active: boolean }[];
  assignedCount: number;
};

const inputClass =
  "mt-1 w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm placeholder:text-slate-400 focus:border-blue-600 focus:outline-none focus:ring-2 focus:ring-blue-600/30 dark:border-slate-700 dark:bg-slate-800";

/** Collection Agents: list, and the form to add a new one (Owner only). */
export function AgentsView({
  agents,
  companies,
}: {
  agents: AgentRow[];
  companies: { slug: string; name: string }[];
}) {
  const router = useRouter();
  const [showForm, setShowForm] = useState(false);
  const [username, setUsername] = useState("");
  const [name, setName] = useState("");
  const [password, setPassword] = useState("");
  const [permissions, setPermissions] = useState<Permissions>(defaultAgentPermissions);
  const [chosen, setChosen] = useState<string[]>(companies.length === 1 ? [companies[0].slug] : []);
  const [error, setError] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();

  const submit = () => {
    setError(null);
    startTransition(async () => {
      const result = await createAgent({
        username,
        name,
        password,
        companySlugs: chosen,
        permissions,
      });
      if (result.ok) {
        router.push(`/agents/${result.userId}`);
      } else {
        setError(result.error);
      }
    });
  };

  return (
    <div className="mx-auto max-w-6xl space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h2 className="text-2xl font-semibold tracking-tight">Collection Agents</h2>
          <p className="text-sm text-slate-500 dark:text-slate-400">
            People who collect payments. Each agent sees only the customers assigned to them.
          </p>
        </div>
        <button
          type="button"
          onClick={() => setShowForm((open) => !open)}
          aria-expanded={showForm}
          className="rounded-lg bg-blue-600 px-4 py-2 text-sm font-medium text-white hover:bg-blue-700 focus:outline-none focus:ring-2 focus:ring-blue-600/40"
        >
          {showForm ? "Hide form" : "Add agent"}
        </button>
      </div>

      {showForm && (
        <form
          onSubmit={(event) => {
            event.preventDefault();
            submit();
          }}
          noValidate
          className="grid gap-4 rounded-2xl border border-slate-200 bg-white p-5 shadow-sm sm:grid-cols-2 dark:border-slate-800 dark:bg-slate-900"
        >
          <h3 className="font-semibold sm:col-span-2">New collection agent</h3>
          <div>
            <label htmlFor="agent-name" className="text-sm font-medium">
              Full name *
            </label>
            <input
              id="agent-name"
              autoComplete="off"
              className={inputClass}
              value={name}
              onChange={(event) => setName(event.target.value)}
            />
          </div>
          <div>
            <label htmlFor="agent-username" className="text-sm font-medium">
              Username *
            </label>
            <input
              id="agent-username"
              autoComplete="off"
              autoCapitalize="none"
              spellCheck={false}
              className={inputClass}
              value={username}
              onChange={(event) => setUsername(event.target.value)}
            />
            <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
              Letters, digits, dot, dash or underscore. They sign in with this.
            </p>
          </div>
          <div>
            <label htmlFor="agent-password" className="text-sm font-medium">
              Password *
            </label>
            <input
              id="agent-password"
              type="password"
              autoComplete="new-password"
              className={inputClass}
              value={password}
              onChange={(event) => setPassword(event.target.value)}
            />
            <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
              At least 8 characters. Tell the agent in person; they cannot change it themselves yet.
            </p>
          </div>
          <fieldset>
            <legend className="text-sm font-medium">Can work in *</legend>
            <div className="mt-2 flex flex-wrap gap-3">
              {companies.map((company) => (
                <label key={company.slug} className="flex items-center gap-2 text-sm">
                  <input
                    type="checkbox"
                    checked={chosen.includes(company.slug)}
                    onChange={(event) =>
                      setChosen((list) =>
                        event.target.checked
                          ? [...list, company.slug]
                          : list.filter((slug) => slug !== company.slug),
                      )
                    }
                  />
                  {company.name}
                </label>
              ))}
            </div>
          </fieldset>
          <fieldset className="sm:col-span-2">
            <legend className="text-sm font-medium">What this agent may do</legend>
            <p className="mb-2 text-xs text-slate-500 dark:text-slate-400">
              The agent will only see and do what is ticked. They always see just their own assigned
              customers. You can change this later.
            </p>
            <PermissionChecklist value={permissions} onChange={setPermissions} />
          </fieldset>

          {error && (
            <p role="alert" className="text-sm text-red-700 sm:col-span-2 dark:text-red-300">
              {error}
            </p>
          )}
          <div className="sm:col-span-2">
            <button
              type="submit"
              disabled={pending}
              className="rounded-lg bg-blue-600 px-5 py-2.5 text-sm font-medium text-white hover:bg-blue-700 disabled:opacity-60"
            >
              {pending ? "Creating..." : "Create agent"}
            </button>
          </div>
        </form>
      )}

      <section
        aria-label="Agent list"
        className="rounded-2xl border border-slate-200 bg-white shadow-sm dark:border-slate-800 dark:bg-slate-900"
      >
        {/* Phones and tablets: one row per agent, tap to open every detail. */}
        {agents.length === 0 ? (
          <MobileEmpty>No agents yet. Use Add agent to create the first one.</MobileEmpty>
        ) : (
          <MobileRecordList>
            {agents.map((agent) => (
              <MobileRecord
                key={agent.id}
                title={agent.name}
                subtitle={agent.username}
                status={
                  <span
                    className={`rounded-full px-2 py-0.5 text-[11px] font-medium ${
                      agent.isActive
                        ? "bg-emerald-100 text-emerald-800 dark:bg-emerald-950 dark:text-emerald-300"
                        : "bg-slate-200 text-slate-700 dark:bg-slate-800 dark:text-slate-300"
                    }`}
                  >
                    {agent.isActive ? "Active" : "Switched off"}
                  </span>
                }
                amount={agent.assignedCount}
                amountCaption={agent.assignedCount === 1 ? "customer" : "customers"}
                href={`/agents/${agent.id}`}
                hrefLabel="Open agent"
                details={[
                  { label: "Agent", value: agent.name },
                  { label: "Username", value: agent.username },
                  {
                    label: "Works in",
                    wide: true,
                    value: (
                      <span className="flex flex-wrap gap-1.5">
                        {agent.companies.map((company) => (
                          <span
                            key={company.slug}
                            className={`rounded-full px-2 py-0.5 text-xs font-medium ${
                              company.active
                                ? "bg-blue-100 text-blue-800 dark:bg-blue-950 dark:text-blue-300"
                                : "bg-slate-100 text-slate-500 line-through dark:bg-slate-800 dark:text-slate-400"
                            }`}
                          >
                            {company.name}
                          </span>
                        ))}
                      </span>
                    ),
                  },
                  { label: "Customers", value: agent.assignedCount },
                  { label: "Last sign-in", value: agent.lastLogin },
                  { label: "Status", value: agent.isActive ? "Active" : "Switched off" },
                ]}
              />
            ))}
          </MobileRecordList>
        )}

        <div className="relative hidden overflow-x-auto lg:block">
          <table className="w-full min-w-[46rem] text-left text-sm">
            <thead className="text-xs uppercase tracking-wide text-slate-500 dark:text-slate-400">
              <tr>
                <th className="px-5 py-3 font-medium">Agent</th>
                <th className="px-5 py-3 font-medium">Works in</th>
                <th className="px-5 py-3 text-right font-medium">Customers</th>
                <th className="px-5 py-3 font-medium">Last sign-in</th>
                <th className="px-5 py-3 font-medium">Status</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
              {agents.length === 0 ? (
                <tr>
                  <td
                    colSpan={5}
                    className="px-5 py-10 text-center text-slate-500 dark:text-slate-400"
                  >
                    No agents yet. Use Add agent to create the first one.
                  </td>
                </tr>
              ) : (
                agents.map((agent) => (
                  <tr key={agent.id}>
                    <td className="px-5 py-3">
                      <Link
                        href={`/agents/${agent.id}`}
                        className="flex items-center gap-3 hover:underline"
                      >
                        <RoleAvatar role="AGENT" className="h-9 w-9" />
                        <span>
                          <span className="block font-medium text-blue-700 dark:text-blue-300">
                            {agent.name}
                          </span>
                          <span className="block text-xs text-slate-500 dark:text-slate-400">
                            {agent.username}
                          </span>
                        </span>
                      </Link>
                    </td>
                    <td className="px-5 py-3">
                      <div className="flex flex-wrap gap-1.5">
                        {agent.companies.map((company) => (
                          <span
                            key={company.slug}
                            className={`rounded-full px-2 py-0.5 text-xs font-medium ${
                              company.active
                                ? "bg-blue-100 text-blue-800 dark:bg-blue-950 dark:text-blue-300"
                                : "bg-slate-100 text-slate-500 line-through dark:bg-slate-800 dark:text-slate-400"
                            }`}
                          >
                            {company.name}
                          </span>
                        ))}
                      </div>
                    </td>
                    <td className="px-5 py-3 text-right">{agent.assignedCount}</td>
                    <td className="px-5 py-3">{agent.lastLogin}</td>
                    <td className="px-5 py-3">
                      <span
                        className={`rounded-full px-2.5 py-0.5 text-xs font-medium ${
                          agent.isActive
                            ? "bg-emerald-100 text-emerald-800 dark:bg-emerald-950 dark:text-emerald-300"
                            : "bg-slate-200 text-slate-700 dark:bg-slate-800 dark:text-slate-300"
                        }`}
                      >
                        {agent.isActive ? "Active" : "Switched off"}
                      </span>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </section>
    </div>
  );
}
