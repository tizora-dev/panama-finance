"use client";

import { useRouter } from "next/navigation";
import { useEffect, useRef, useState, useTransition } from "react";
import { createPortal } from "react-dom";
import { changeOwnLogin } from "@/app/(app)/account/actions";
import { signOut } from "@/app/login/actions";
import { RoleAvatar } from "@/components/brand-logo";
import { MIN_PASSWORD_LENGTH } from "@/lib/password-rules";

const inputClass =
  "mt-1.5 w-full rounded-xl border border-slate-300 bg-white px-3.5 py-2.5 text-sm shadow-sm focus:border-blue-600 focus:outline-none focus:ring-4 focus:ring-blue-600/15 dark:border-slate-700 dark:bg-slate-800";

/**
 * The person at the top right. Click for a small menu: their name and login, "Change password" (a popup)
 * and "Log out".
 */
export function AccountMenu({
  name,
  username,
  role,
}: {
  name: string;
  username: string;
  role: "OWNER" | "AGENT";
}) {
  const [open, setOpen] = useState(false);
  const [dialog, setDialog] = useState(false);
  const box = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) return;
    const onClick = (event: MouseEvent) => {
      if (box.current && !box.current.contains(event.target as Node)) setOpen(false);
    };
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") setOpen(false);
    };
    document.addEventListener("mousedown", onClick);
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("mousedown", onClick);
      document.removeEventListener("keydown", onKey);
    };
  }, [open]);

  const owner = role === "OWNER";

  return (
    <div className="relative" ref={box}>
      <button
        type="button"
        onClick={() => setOpen((value) => !value)}
        aria-haspopup="menu"
        aria-expanded={open}
        aria-label={`Account menu for ${name}, ${owner ? "Owner" : "Collection Agent"}`}
        className="flex items-center gap-2.5 rounded-xl border-l border-slate-200 py-0.5 pl-2 pr-1 hover:bg-slate-50 focus:outline-none focus:ring-2 focus:ring-blue-600/30 sm:pl-3 dark:border-slate-700 dark:hover:bg-slate-800"
      >
        <RoleAvatar role={role} className="h-9 w-9" />
        <span className="hidden text-left leading-tight sm:block">
          <span className="block text-sm font-semibold">{name}</span>
          <span
            className={`inline-block rounded-full px-2 text-[10px] font-semibold uppercase tracking-wide ${
              owner
                ? "bg-blue-100 text-blue-800 dark:bg-blue-950 dark:text-blue-300"
                : "bg-amber-100 text-amber-800 dark:bg-amber-950 dark:text-amber-300"
            }`}
          >
            {owner ? "Owner login" : "Agent login"}
          </span>
        </span>
        <svg
          viewBox="0 0 24 24"
          fill="none"
          stroke="currentColor"
          strokeWidth={2}
          strokeLinecap="round"
          strokeLinejoin="round"
          className="hidden h-4 w-4 text-slate-400 sm:block"
          aria-hidden="true"
        >
          <path d="m6 9 6 6 6-6" />
        </svg>
      </button>

      {open && (
        <div
          role="menu"
          className="fixed inset-x-3 top-[4.25rem] z-50 overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-xl sm:absolute sm:inset-x-auto sm:right-0 sm:top-auto sm:mt-2 sm:w-64 dark:border-slate-700 dark:bg-slate-900"
        >
          <div className="border-b border-slate-100 px-4 py-3 dark:border-slate-800">
            <p className="text-sm font-semibold">{name}</p>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              {username} · {owner ? "Owner" : "Collection Agent"}
            </p>
          </div>
          <button
            type="button"
            role="menuitem"
            onClick={() => {
              setOpen(false);
              setDialog(true);
            }}
            className="flex w-full items-center gap-3 px-4 py-3 text-left text-sm font-medium hover:bg-slate-50 dark:hover:bg-slate-800"
          >
            <svg
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              strokeWidth={1.8}
              strokeLinecap="round"
              strokeLinejoin="round"
              className="h-5 w-5 text-slate-500"
              aria-hidden="true"
            >
              <rect x="4" y="10" width="16" height="10" rx="2" />
              <path d="M8 10V7a4 4 0 0 1 8 0v3" />
            </svg>
            {owner ? "Username and password" : "Change password"}
          </button>
          <form action={signOut} className="border-t border-slate-100 dark:border-slate-800">
            <button
              type="submit"
              role="menuitem"
              className="flex w-full items-center gap-3 px-4 py-3 text-left text-sm font-medium text-red-700 hover:bg-red-50 dark:text-red-300 dark:hover:bg-red-950/40"
            >
              <svg
                viewBox="0 0 24 24"
                fill="none"
                stroke="currentColor"
                strokeWidth={1.8}
                strokeLinecap="round"
                strokeLinejoin="round"
                className="h-5 w-5"
                aria-hidden="true"
              >
                <path d="M15 4h3a2 2 0 0 1 2 2v12a2 2 0 0 1-2 2h-3" />
                <path d="M10 17l-5-5 5-5M5 12h11" />
              </svg>
              Log out
            </button>
          </form>
        </div>
      )}

      {dialog && (
        <AccountDialog
          username={username}
          canChangeUsername={owner}
          onClose={() => setDialog(false)}
        />
      )}
    </div>
  );
}

function AccountDialog({
  username,
  canChangeUsername,
  onClose,
}: {
  username: string;
  canChangeUsername: boolean;
  onClose: () => void;
}) {
  const router = useRouter();
  const [newUsername, setNewUsername] = useState(username);
  const [saved, setSaved] = useState<{ username: boolean; password: boolean } | null>(null);
  const [current, setCurrent] = useState("");
  const [next, setNext] = useState("");
  const [confirm, setConfirm] = useState("");
  const [show, setShow] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [done, setDone] = useState(false);
  const [pending, startTransition] = useTransition();
  const first = useRef<HTMLInputElement>(null);

  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") onClose();
    };
    document.addEventListener("keydown", onKey);
    const previous = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    first.current?.focus();
    return () => {
      document.removeEventListener("keydown", onKey);
      document.body.style.overflow = previous;
    };
  }, [onClose]);

  const submit = () => {
    setError(null);
    startTransition(async () => {
      const result = await changeOwnLogin({
        current,
        username: canChangeUsername ? newUsername : undefined,
        next,
        confirm,
      });
      if (result.ok) {
        setSaved({ username: result.usernameChanged, password: result.passwordChanged });
        router.refresh();
        setDone(true);
        setCurrent("");
        setNext("");
        setConfirm("");
      } else {
        setError(result.error);
      }
    });
  };

  return createPortal(
    <div
      className="fixed inset-0 z-[100] flex items-center justify-center bg-slate-950/50 p-4 backdrop-blur-sm"
      onMouseDown={(event) => {
        if (event.target === event.currentTarget) onClose();
      }}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="password-title"
        className="w-full max-w-md rounded-2xl bg-white p-6 shadow-2xl ring-1 ring-slate-900/10 dark:bg-slate-900 dark:ring-white/10"
      >
        <div className="flex items-start justify-between gap-4">
          <div>
            <h3 id="password-title" className="text-lg font-semibold">
              {canChangeUsername ? "Username and password" : "Change password"}
            </h3>
            <p className="mt-0.5 text-sm text-slate-500 dark:text-slate-400">
              {canChangeUsername
                ? "Change either one or both. Your current password is needed to save. You stay signed in."
                : `Use at least ${MIN_PASSWORD_LENGTH} characters. You stay signed in.`}
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close"
            className="rounded-lg p-1.5 text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-800"
          >
            <svg
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              strokeWidth={2}
              strokeLinecap="round"
              className="h-5 w-5"
              aria-hidden="true"
            >
              <path d="M6 6l12 12M18 6L6 18" />
            </svg>
          </button>
        </div>

        {done ? (
          <div className="mt-5 space-y-4">
            <p
              role="status"
              className="rounded-xl bg-emerald-50 px-4 py-3 text-sm text-emerald-800 dark:bg-emerald-950/40 dark:text-emerald-300"
            >
              {saved?.username && saved.password
                ? "Your username and password were changed. Use the new ones the next time you sign in."
                : saved?.username
                  ? "Your username was changed. Sign in with the new username next time."
                  : "Your password was changed. Use the new one the next time you sign in."}
            </p>
            <div className="flex justify-end">
              <button
                type="button"
                onClick={onClose}
                className="rounded-xl bg-blue-600 px-5 py-2.5 text-sm font-semibold text-white shadow-md shadow-blue-600/25 hover:bg-blue-700"
              >
                Done
              </button>
            </div>
          </div>
        ) : (
          <form
            className="mt-5 space-y-4"
            onSubmit={(event) => {
              event.preventDefault();
              submit();
            }}
          >
            {canChangeUsername && (
              <label className="block text-sm font-medium">
                Username
                <input
                  ref={first}
                  autoComplete="username"
                  className={inputClass}
                  value={newUsername}
                  onChange={(event) => setNewUsername(event.target.value)}
                />
                <span className="mt-1 block text-xs font-normal text-slate-500 dark:text-slate-400">
                  3 to 30 letters, digits, dot, dash or underscore. This is what you type to sign
                  in.
                </span>
              </label>
            )}
            <label className="block text-sm font-medium">
              Current password
              <input
                ref={canChangeUsername ? undefined : first}
                type={show ? "text" : "password"}
                autoComplete="current-password"
                className={inputClass}
                value={current}
                onChange={(event) => setCurrent(event.target.value)}
              />
            </label>
            <label className="block text-sm font-medium">
              {canChangeUsername
                ? "New password (leave empty to keep the current one)"
                : "New password"}
              <input
                type={show ? "text" : "password"}
                autoComplete="new-password"
                className={inputClass}
                value={next}
                onChange={(event) => setNext(event.target.value)}
              />
            </label>
            <label className="block text-sm font-medium">
              Confirm new password
              <input
                type={show ? "text" : "password"}
                autoComplete="new-password"
                className={inputClass}
                value={confirm}
                onChange={(event) => setConfirm(event.target.value)}
              />
            </label>
            <label className="flex items-center gap-2 text-sm">
              <input
                type="checkbox"
                checked={show}
                onChange={(event) => setShow(event.target.checked)}
              />
              Show passwords
            </label>

            {error && (
              <p role="alert" className="text-sm text-red-700 dark:text-red-300">
                {error}
              </p>
            )}

            <div className="flex justify-end gap-3 pt-1">
              <button
                type="button"
                onClick={onClose}
                className="rounded-xl border border-slate-300 px-4 py-2.5 text-sm font-medium hover:bg-slate-100 dark:border-slate-700 dark:hover:bg-slate-800"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={pending}
                className="rounded-xl bg-blue-600 px-5 py-2.5 text-sm font-semibold text-white shadow-md shadow-blue-600/25 hover:bg-blue-700 disabled:opacity-60"
              >
                {pending ? "Saving..." : "Save"}
              </button>
            </div>
          </form>
        )}
      </div>
    </div>,
    document.body,
  );
}
