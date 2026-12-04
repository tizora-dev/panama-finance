"use client";

import { useActionState, useState, type ReactNode } from "react";
import { signIn, type LoginState } from "@/app/login/actions";

const initialState: LoginState = { error: null };

const inputClass =
  "w-full rounded-xl border border-slate-200 bg-white py-3 pl-10 pr-3 text-sm text-slate-900 placeholder:text-slate-400 focus:border-blue-600 focus:outline-none focus:ring-2 focus:ring-blue-600/30 aria-[invalid=true]:border-red-500 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100";

type LoginRole = "OWNER" | "AGENT";

const roleOptions: { value: LoginRole; label: string; hint: string }[] = [
  { value: "OWNER", label: "Owner", hint: "Business owner / administrator" },
  { value: "AGENT", label: "Agent", hint: "Collection agent" },
];

function FieldIcon({ children }: { children: ReactNode }) {
  return (
    <svg
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth={1.8}
      strokeLinecap="round"
      strokeLinejoin="round"
      className="pointer-events-none absolute left-3 top-1/2 h-5 w-5 -translate-y-1/2 text-slate-400"
      aria-hidden="true"
    >
      {children}
    </svg>
  );
}

/** Sign-in form. It posts to a server action that checks the credentials and starts the session. */
export function LoginForm() {
  const [state, formAction, pending] = useActionState(signIn, initialState);
  const [showPassword, setShowPassword] = useState(false);
  const [role, setRole] = useState<LoginRole>("OWNER");
  const selected = roleOptions.find((option) => option.value === role) ?? roleOptions[0];

  return (
    <form action={formAction} className="space-y-5">
      <input type="hidden" name="loginAs" value={role} />

      <div>
        <div
          role="radiogroup"
          aria-label="Sign in as"
          className="grid grid-cols-2 gap-1 rounded-2xl bg-slate-100 p-1 dark:bg-slate-800"
        >
          {roleOptions.map((option) => (
            <button
              key={option.value}
              type="button"
              role="radio"
              aria-checked={role === option.value}
              onClick={() => setRole(option.value)}
              className={`rounded-xl px-3 py-2.5 text-sm font-medium transition-colors ${
                role === option.value
                  ? "bg-slate-950 text-white shadow-md dark:bg-white dark:text-slate-900"
                  : "text-slate-600 hover:text-slate-900 dark:text-slate-400 dark:hover:text-slate-100"
              }`}
            >
              {option.label}
            </button>
          ))}
        </div>
        <p className="mt-2 text-center text-xs text-slate-500 dark:text-slate-400">
          Signing in as <strong>{selected.label}</strong> ({selected.hint})
        </p>
      </div>

      {state.error && (
        <div
          role="alert"
          className="flex items-start gap-2 rounded-lg border border-red-300 bg-red-50 px-3 py-2.5 text-sm text-red-800 dark:border-red-900 dark:bg-red-950/40 dark:text-red-200"
        >
          <svg
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            strokeWidth={1.8}
            strokeLinecap="round"
            strokeLinejoin="round"
            className="mt-0.5 h-4 w-4 shrink-0"
            aria-hidden="true"
          >
            <circle cx="12" cy="12" r="9" />
            <path d="M12 8v5M12 16.5v.01" />
          </svg>
          {state.error}
        </div>
      )}

      <div>
        <label htmlFor="username" className="text-sm font-medium">
          Username
        </label>
        <div className="relative mt-1.5">
          <FieldIcon>
            <circle cx="12" cy="8" r="3.5" />
            <path d="M5 20c0-3.6 3.1-6 7-6s7 2.4 7 6" />
          </FieldIcon>
          <input
            id="username"
            name="username"
            type="text"
            autoComplete="username"
            autoCapitalize="none"
            spellCheck={false}
            required
            aria-invalid={state.error ? true : undefined}
            className={inputClass}
          />
        </div>
      </div>

      <div>
        <label htmlFor="password" className="text-sm font-medium">
          Password
        </label>
        <div className="relative mt-1.5">
          <FieldIcon>
            <rect x="4" y="10" width="16" height="11" rx="2" />
            <path d="M8 10V7a4 4 0 0 1 8 0v3" />
          </FieldIcon>
          <input
            id="password"
            name="password"
            type={showPassword ? "text" : "password"}
            autoComplete="current-password"
            required
            aria-invalid={state.error ? true : undefined}
            className={`${inputClass} pr-16`}
          />
          <button
            type="button"
            onClick={() => setShowPassword((visible) => !visible)}
            aria-pressed={showPassword}
            className="absolute inset-y-0 right-0 px-3 text-xs font-medium text-slate-500 hover:text-slate-900 dark:text-slate-400 dark:hover:text-slate-100"
          >
            {showPassword ? "Hide" : "Show"}
          </button>
        </div>
      </div>

      <button
        type="submit"
        disabled={pending}
        className="w-full rounded-xl bg-blue-700 px-4 py-3 text-sm font-semibold text-white shadow-lg shadow-blue-900/20 hover:bg-blue-800 focus:outline-none focus:ring-2 focus:ring-blue-600/40 disabled:cursor-not-allowed disabled:opacity-60"
      >
        {pending ? "Signing in..." : `Sign in as ${selected.label}`}
      </button>
    </form>
  );
}
