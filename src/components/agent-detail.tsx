"use client";

import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import {
  resetAgentPassword,
  setAgentActive,
  setAgentAssignments,
  setAgentCompanyAccess,
  deleteAgent,
  setAgentPermissions,
} from "@/app/(app)/agents/actions";
import { RoleAvatar } from "@/components/brand-logo";
import { PermissionChecklist } from "@/components/permission-checklist";
import type { Permissions } from "@/lib/permissions";

export type AgentCompanyAccess = {
  slug: string;
  name: string;
  hasAccess: boolean;
  permissions: Permissions;
  customers: {
    id: string;
    code: string;
    name: string;
    area: string;
    inactive: boolean;
    assigned: boolean;
  }[];
};

const card =
  "rounded-2xl border border-slate-200 bg-white p-5 shadow-sm dark:border-slate-800 dark:bg-slate-900";
const inputClass =
  "mt-1 w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm placeholder:text-slate-400 focus:border-blue-600 focus:outline-none focus:ring-2 focus:ring-blue-600/30 dark:border-slate-700 dark:bg-slate-800";

type Message = { ok: boolean; text: string } | null;

function Notice({ message }: { message: Message }) {
  if (!message) return null;
  return (
    <p
      role={message.ok ? "status" : "alert"}
      className={`text-sm ${message.ok ? "text-emerald-700 dark:text-emerald-300" : "text-red-700 dark:text-red-300"}`}
    >
      {message.text}
    </p>
  );
}

/** One agent: switch on/off, company access, password, and which customers they look after. */
export function AgentDetail({
  agent,
  companies,
}: {
  agent: {
    id: string;
    name: string;
    username: string;
    isActive: boolean;
    lastLogin: string;
    locked: boolean;
  };
  companies: AgentCompanyAccess[];
}) {
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  const [statusMessage, setStatusMessage] = useState<Message>(null);

  // password
  const [password, setPassword] = useState("");
  const [passwordMessage, setPasswordMessage] = useState<Message>(null);

  // delete
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [deleteMessage, setDeleteMessage] = useState<Message>(null);

  // what the agent may do, per company
  const [permissionDrafts, setPermissionDrafts] = useState<Record<string, Permissions>>(() =>
    Object.fromEntries(companies.map((company) => [company.slug, company.permissions])),
  );
  const [permissionMessage, setPermissionMessage] = useState<Message>(null);

  // assignments
  const accessible = companies.filter((company) => company.hasAccess);
  const [activeSlug, setActiveSlug] = useState(accessible[0]?.slug ?? "");
  const activeCompany = accessible.find((company) => company.slug === activeSlug) ?? accessible[0];
  const [selection, setSelection] = useState<Record<string, Set<string>>>(() =>
    Object.fromEntries(
      companies.map((company) => [
        company.slug,
        new Set(company.customers.filter((customer) => customer.assigned).map((c) => c.id)),
      ]),
    ),
  );
  const [query, setQuery] = useState("");
  const [assignMessage, setAssignMessage] = useState<Message>(null);

  const selected = activeCompany
    ? (selection[activeCompany.slug] ?? new Set<string>())
    : new Set<string>();
  const needle = query.trim().toLowerCase();
  const shown = (activeCompany?.customers ?? []).filter(
    (customer) =>
      !needle ||
      `${customer.name} ${customer.code} ${customer.area}`.toLowerCase().includes(needle),
  );

  const run = (
    fn: () => Promise<{ ok: true } | { ok: false; error: string }>,
    done: (m: Message) => void,
    okText: string,
  ) => {
    startTransition(async () => {
      const result = await fn();
      done(result.ok ? { ok: true, text: okText } : { ok: false, text: result.error });
      if (result.ok) router.refresh();
    });
  };

  const toggle = (customerId: string, on: boolean) => {
    if (!activeCompany) return;
    setSelection((current) => {
      const next = new Set(current[activeCompany.slug]);
      if (on) next.add(customerId);
      else next.delete(customerId);
      return { ...current, [activeCompany.slug]: next };
    });
  };

  return (
    <div className="mx-auto max-w-5xl space-y-6">
      <section className={`${card} flex flex-wrap items-center justify-between gap-4`}>
        <div className="flex items-center gap-4">
          <RoleAvatar role="AGENT" className="h-14 w-14" />
          <div>
            <h2 className="text-2xl font-semibold tracking-tight">{agent.name}</h2>
            <p className="text-sm text-slate-500 dark:text-slate-400">
              Username <strong>{agent.username}</strong> · Last sign-in: {agent.lastLogin}
            </p>
            <div className="mt-1 flex flex-wrap gap-2">
              <span
                className={`rounded-full px-2.5 py-0.5 text-xs font-medium ${
                  agent.isActive
                    ? "bg-emerald-100 text-emerald-800 dark:bg-emerald-950 dark:text-emerald-300"
                    : "bg-slate-200 text-slate-700 dark:bg-slate-800 dark:text-slate-300"
                }`}
              >
                {agent.isActive ? "Active" : "Switched off"}
              </span>
              {agent.locked && (
                <span className="rounded-full bg-amber-100 px-2.5 py-0.5 text-xs font-medium text-amber-800 dark:bg-amber-950 dark:text-amber-300">
                  Locked (too many wrong passwords). Resetting the password unlocks it.
                </span>
              )}
            </div>
          </div>
        </div>
        <div className="flex flex-col items-end gap-2">
          <button
            type="button"
            disabled={pending}
            onClick={() =>
              run(
                () => setAgentActive({ userId: agent.id, active: !agent.isActive }),
                setStatusMessage,
                agent.isActive ? "Agent switched off." : "Agent switched on.",
              )
            }
            className={`rounded-lg px-4 py-2 text-sm font-medium disabled:opacity-60 ${
              agent.isActive
                ? "border border-red-300 text-red-700 hover:bg-red-50 dark:border-red-900 dark:text-red-300 dark:hover:bg-red-950/40"
                : "bg-blue-600 text-white hover:bg-blue-700"
            }`}
          >
            {agent.isActive ? "Switch off this agent" : "Switch on this agent"}
          </button>
          <Notice message={statusMessage} />
        </div>
      </section>

      <section className={card}>
        <h3 className="font-semibold">Company access</h3>
        <p className="text-sm text-slate-500 dark:text-slate-400">
          The agent can only work in the companies ticked here. Removing a company also takes that
          company&apos;s customers off the agent.
        </p>
        <div className="mt-3 flex flex-wrap gap-4">
          {companies.map((company) => (
            <label key={company.slug} className="flex items-center gap-2 text-sm">
              <input
                type="checkbox"
                checked={company.hasAccess}
                disabled={pending}
                onChange={(event) =>
                  run(
                    () =>
                      setAgentCompanyAccess({
                        userId: agent.id,
                        companySlug: company.slug,
                        enabled: event.target.checked,
                      }),
                    setStatusMessage,
                    event.target.checked
                      ? `${agent.name} can now work in ${company.name}.`
                      : `${agent.name} no longer has access to ${company.name}.`,
                  )
                }
              />
              {company.name}
            </label>
          ))}
        </div>
      </section>

      <section className={card}>
        <div className="flex flex-wrap items-end justify-between gap-3">
          <div>
            <h3 className="font-semibold">Assigned customers</h3>
            <p className="text-sm text-slate-500 dark:text-slate-400">
              The agent sees, collects from and enters payments for only these customers.
            </p>
          </div>
          {accessible.length > 1 && (
            <div role="tablist" className="flex gap-2">
              {accessible.map((company) => (
                <button
                  key={company.slug}
                  type="button"
                  role="tab"
                  aria-selected={company.slug === activeCompany?.slug}
                  onClick={() => {
                    setActiveSlug(company.slug);
                    setQuery("");
                    setAssignMessage(null);
                  }}
                  className={`rounded-full px-3 py-1.5 text-sm font-medium ${
                    company.slug === activeCompany?.slug
                      ? "bg-blue-600 text-white"
                      : "bg-slate-100 text-slate-700 hover:bg-slate-200 dark:bg-slate-800 dark:text-slate-300"
                  }`}
                >
                  {company.name}
                </button>
              ))}
            </div>
          )}
        </div>

        {!activeCompany ? (
          <p className="mt-4 text-sm text-slate-500 dark:text-slate-400">
            Give this agent access to a company first.
          </p>
        ) : (
          <>
            <div className="mt-4 flex flex-wrap items-center gap-3">
              <label className="min-w-[12rem] flex-1">
                <span className="sr-only">Search customers</span>
                <input
                  type="search"
                  value={query}
                  onChange={(event) => setQuery(event.target.value)}
                  placeholder="Search customers"
                  className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm placeholder:text-slate-400 focus:border-blue-600 focus:outline-none focus:ring-2 focus:ring-blue-600/30 dark:border-slate-700 dark:bg-slate-800"
                />
              </label>
              <button
                type="button"
                onClick={() =>
                  setSelection((current) => {
                    const next = new Set(current[activeCompany.slug]);
                    for (const customer of shown) next.add(customer.id);
                    return { ...current, [activeCompany.slug]: next };
                  })
                }
                className="rounded-lg border border-slate-300 px-3 py-2 text-sm hover:bg-slate-100 dark:border-slate-700 dark:hover:bg-slate-800"
              >
                Select shown
              </button>
              <button
                type="button"
                onClick={() =>
                  setSelection((current) => {
                    const next = new Set(current[activeCompany.slug]);
                    for (const customer of shown) next.delete(customer.id);
                    return { ...current, [activeCompany.slug]: next };
                  })
                }
                className="rounded-lg border border-slate-300 px-3 py-2 text-sm hover:bg-slate-100 dark:border-slate-700 dark:hover:bg-slate-800"
              >
                Clear shown
              </button>
            </div>

            <ul className="mt-3 max-h-96 divide-y divide-slate-100 overflow-auto rounded-xl border border-slate-200 dark:divide-slate-800 dark:border-slate-800">
              {shown.length === 0 ? (
                <li className="px-4 py-6 text-center text-sm text-slate-500 dark:text-slate-400">
                  No customers to show.
                </li>
              ) : (
                shown.map((customer) => (
                  <li key={customer.id}>
                    <label className="flex cursor-pointer items-center gap-3 px-4 py-2.5 text-sm hover:bg-slate-50 dark:hover:bg-slate-800/60">
                      <input
                        type="checkbox"
                        checked={selected.has(customer.id)}
                        onChange={(event) => toggle(customer.id, event.target.checked)}
                      />
                      <span className="flex-1">
                        <span className="font-medium">{customer.name}</span>{" "}
                        <span className="font-mono text-xs text-slate-500 dark:text-slate-400">
                          {customer.code}
                        </span>
                        {customer.inactive && (
                          <span className="ml-2 text-xs text-slate-500">(inactive)</span>
                        )}
                      </span>
                      <span className="text-xs text-slate-500 dark:text-slate-400">
                        {customer.area}
                      </span>
                    </label>
                  </li>
                ))
              )}
            </ul>

            <div className="mt-3 flex flex-wrap items-center gap-3">
              <button
                type="button"
                disabled={pending}
                onClick={() =>
                  run(
                    () =>
                      setAgentAssignments({
                        userId: agent.id,
                        companySlug: activeCompany.slug,
                        customerIds: [...selected],
                      }),
                    setAssignMessage,
                    `Saved: ${selected.size} customer(s) assigned.`,
                  )
                }
                className="rounded-lg bg-blue-600 px-4 py-2 text-sm font-medium text-white hover:bg-blue-700 disabled:opacity-60"
              >
                {pending ? "Saving..." : "Save assignments"}
              </button>
              <span className="text-sm text-slate-500 dark:text-slate-400">
                {selected.size} selected
              </span>
              <Notice message={assignMessage} />
            </div>
          </>
        )}
      </section>

      <section className={card}>
        <h3 className="font-semibold">What this agent may do</h3>
        <p className="text-sm text-slate-500 dark:text-slate-400">
          The agent sees only what is ticked, in the menu and on every page, and the server refuses
          anything else. They always see just their own assigned customers.
        </p>
        {accessible.length === 0 ? (
          <p className="mt-3 text-sm text-slate-500 dark:text-slate-400">
            Give this agent access to a company first.
          </p>
        ) : (
          accessible.map((company) => (
            <div key={company.slug} className="mt-4">
              {accessible.length > 1 && <p className="mb-2 text-sm font-medium">{company.name}</p>}
              <PermissionChecklist
                value={permissionDrafts[company.slug] ?? company.permissions}
                onChange={(next) =>
                  setPermissionDrafts((current) => ({ ...current, [company.slug]: next }))
                }
                disabled={pending}
              />
              <div className="mt-3 flex flex-wrap items-center gap-3">
                <button
                  type="button"
                  disabled={pending}
                  onClick={() =>
                    run(
                      () =>
                        setAgentPermissions({
                          userId: agent.id,
                          companySlug: company.slug,
                          permissions: permissionDrafts[company.slug] ?? company.permissions,
                        }),
                      setPermissionMessage,
                      `Saved for ${company.name}.`,
                    )
                  }
                  className="rounded-lg bg-blue-600 px-4 py-2 text-sm font-medium text-white hover:bg-blue-700 disabled:opacity-60"
                >
                  {pending
                    ? "Saving..."
                    : `Save${accessible.length > 1 ? ` for ${company.name}` : ""}`}
                </button>
              </div>
            </div>
          ))
        )}
        <div className="mt-2">
          <Notice message={permissionMessage} />
        </div>
      </section>

      <section className={card}>
        <h3 className="font-semibold">Reset password</h3>
        <p className="text-sm text-slate-500 dark:text-slate-400">
          Sets a new password and unlocks the account. Tell the agent in person.
        </p>
        <form
          onSubmit={(event) => {
            event.preventDefault();
            run(
              () => resetAgentPassword({ userId: agent.id, password }),
              setPasswordMessage,
              "Password changed.",
            );
            setPassword("");
          }}
          className="mt-3 flex flex-wrap items-end gap-3"
        >
          <div className="min-w-[14rem]">
            <label htmlFor="new-password" className="text-sm font-medium">
              New password
            </label>
            <input
              id="new-password"
              type="password"
              autoComplete="new-password"
              className={inputClass}
              value={password}
              onChange={(event) => setPassword(event.target.value)}
            />
          </div>
          <button
            type="submit"
            disabled={pending}
            className="rounded-lg border border-slate-300 px-4 py-2 text-sm font-medium hover:bg-slate-100 disabled:opacity-60 dark:border-slate-700 dark:hover:bg-slate-800"
          >
            Change password
          </button>
          <Notice message={passwordMessage} />
        </form>
      </section>

      <section className="rounded-2xl border border-red-200 bg-white p-5 shadow-sm dark:border-red-900 dark:bg-slate-900">
        <h3 className="font-semibold text-red-700 dark:text-red-300">Delete this agent</h3>
        <p className="mt-1 text-sm text-slate-500 dark:text-slate-400">
          {agent.name} can no longer sign in and disappears from the lists. Their customers become
          unassigned. Payments they collected and the history stay, so receipts still show who
          collected. To stop them only for a while, use &quot;Switch off&quot; instead.
        </p>
        {!confirmDelete ? (
          <button
            type="button"
            onClick={() => setConfirmDelete(true)}
            className="mt-3 rounded-lg border border-red-300 px-4 py-2 text-sm font-medium text-red-700 hover:bg-red-50 dark:border-red-900 dark:text-red-300 dark:hover:bg-red-950/40"
          >
            Delete agent...
          </button>
        ) : (
          <div className="mt-3 flex flex-wrap items-center gap-3">
            <button
              type="button"
              disabled={pending}
              onClick={() =>
                startTransition(async () => {
                  const result = await deleteAgent({ userId: agent.id });
                  if (result.ok) router.push("/agents");
                  else setDeleteMessage({ ok: false, text: result.error });
                })
              }
              className="rounded-lg bg-red-600 px-4 py-2 text-sm font-medium text-white hover:bg-red-700 disabled:opacity-60"
            >
              {pending ? "Deleting..." : `Yes, delete ${agent.name}`}
            </button>
            <button
              type="button"
              onClick={() => {
                setConfirmDelete(false);
                setDeleteMessage(null);
              }}
              className="rounded-lg border border-slate-300 px-4 py-2 text-sm font-medium hover:bg-slate-100 dark:border-slate-700 dark:hover:bg-slate-800"
            >
              Cancel
            </button>
          </div>
        )}
        <div className="mt-2">
          <Notice message={deleteMessage} />
        </div>
      </section>
    </div>
  );
}
