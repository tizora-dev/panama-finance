import type { Metadata } from "next";
import type { ReactNode } from "react";
import { LogoMark } from "@/components/brand-logo";
import { LoginForm } from "@/components/login-form";
import { ThemeToggle } from "@/components/theme-toggle";

export const metadata: Metadata = { title: "Sign in" };

function Feature({ title, text, children }: { title: string; text: string; children: ReactNode }) {
  return (
    <li className="flex gap-4">
      <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-white/10 text-white ring-1 ring-white/20">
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
          {children}
        </svg>
      </span>
      <span>
        <span className="block font-medium text-white">{title}</span>
        <span className="block text-sm text-white/70">{text}</span>
      </span>
    </li>
  );
}

/** A picture of the dashboard built from plain shapes, so it shows no numbers at all. */
function DashboardSketch() {
  const bars = [38, 55, 44, 72, 50, 84, 62];
  return (
    <div
      aria-hidden="true"
      className="relative mx-auto w-full max-w-md rounded-3xl bg-white/10 p-4 shadow-2xl ring-1 ring-white/20 backdrop-blur"
    >
      <div className="grid grid-cols-3 gap-3">
        <div className="col-span-2 rounded-2xl bg-white/90 p-4">
          <div className="flex items-center gap-2">
            <span className="h-7 w-7 rounded-lg bg-blue-700" />
            <span className="h-2.5 w-24 rounded-full bg-slate-300" />
          </div>
          <span className="mt-4 block h-5 w-32 rounded-full bg-slate-800" />
          <span className="mt-2 block h-2 w-20 rounded-full bg-slate-200" />
        </div>
        <div className="rounded-2xl bg-white/20 p-4">
          <span className="block h-2.5 w-10 rounded-full bg-white/60" />
          <span className="mt-4 block h-4 w-14 rounded-full bg-white/80" />
        </div>
      </div>
      <div className="mt-3 rounded-2xl bg-white/90 p-4">
        <span className="block h-2.5 w-28 rounded-full bg-slate-300" />
        <div className="mt-4 flex h-24 items-end gap-2">
          {bars.map((height, index) => (
            <span
              key={index}
              style={{ height: `${height}%` }}
              className={`flex-1 rounded-t-md ${index === 5 ? "bg-blue-700" : "bg-blue-200"}`}
            />
          ))}
        </div>
      </div>
      <div className="mt-3 space-y-2 rounded-2xl bg-white/90 p-4">
        {[0, 1].map((row) => (
          <div key={row} className="flex items-center gap-3">
            <span className="h-6 w-6 rounded-md bg-slate-200" />
            <span className="h-2.5 flex-1 rounded-full bg-slate-200" />
            <span className="h-2.5 w-12 rounded-full bg-emerald-300" />
          </div>
        ))}
      </div>
    </div>
  );
}

export default function LoginPage() {
  return (
    <main className="flex flex-1 items-center justify-center bg-slate-100 p-3 font-sans text-slate-900 sm:p-6 dark:bg-slate-950 dark:text-slate-100">
      <div className="grid w-full max-w-6xl overflow-hidden rounded-3xl bg-white shadow-2xl shadow-slate-900/10 ring-1 ring-slate-200 lg:min-h-[40rem] lg:grid-cols-2 dark:bg-slate-900 dark:ring-slate-800">
        {/* Sign-in panel */}
        <section className="relative flex flex-col justify-center px-6 py-12 sm:px-12">
          <div className="absolute right-4 top-4">
            <ThemeToggle />
          </div>

          <div className="mx-auto w-full max-w-sm">
            <div className="mb-10 flex items-center gap-4">
              <LogoMark className="h-16 w-16" />
              <div className="leading-tight">
                <p className="text-xl font-semibold tracking-tight">Finance Collection</p>
                <p className="text-sm text-slate-500 dark:text-slate-400">Management System</p>
              </div>
            </div>

            <h1 className="text-3xl font-semibold tracking-tight">Welcome back</h1>
            <p className="mt-2 text-sm text-slate-500 dark:text-slate-400">
              Choose how you sign in, then enter your username and password.
            </p>

            <div className="mt-8">
              <LoginForm />
            </div>

            <p className="mt-8 text-center text-xs text-slate-400 dark:text-slate-500">
              Authorised staff only. Nothing opens without signing in first.
            </p>
          </div>
        </section>

        {/* Brand panel (large screens) */}
        <section className="relative m-3 hidden overflow-hidden rounded-[1.75rem] bg-gradient-to-br from-blue-600 via-blue-800 to-blue-950 p-10 text-white lg:flex lg:flex-col lg:justify-between">
          <div
            aria-hidden="true"
            className="absolute -right-24 -top-24 h-80 w-80 rounded-full bg-white/10 blur-3xl"
          />
          <div
            aria-hidden="true"
            className="absolute -bottom-32 -left-16 h-80 w-80 rounded-full bg-indigo-400/20 blur-3xl"
          />
          <div
            aria-hidden="true"
            className="absolute inset-0 opacity-[0.07] [background-image:radial-gradient(circle_at_1px_1px,white_1px,transparent_0)] [background-size:24px_24px]"
          />

          <div className="relative max-w-sm">
            <LogoMark className="mb-6 h-20 w-20 rounded-full ring-4 ring-white/25 drop-shadow-xl" />
            <h2 className="text-3xl font-semibold leading-tight tracking-tight">
              Every instalment, collected and accounted for.
            </h2>
            <p className="mt-3 text-sm text-white/75">
              One place for customers, loans and daily collections, kept separate for each of your
              companies.
            </p>
          </div>

          <div className="relative my-8">
            <DashboardSketch />
          </div>

          <ul className="relative space-y-5">
            <Feature
              title="Two companies, kept apart"
              text="Each company's data stays in its own space."
            >
              <path d="M3 21h18M5 21V8l7-4 7 4v13" />
              <path d="M9 21v-6h6v6M9 11h.01M15 11h.01" />
            </Feature>
            <Feature
              title="Owner and agent logins"
              text="Everyone sees only what their role allows."
            >
              <circle cx="9" cy="8" r="3.5" />
              <path d="M2.5 20c0-3.6 2.9-6 6.5-6s6.5 2.4 6.5 6" />
              <path d="M16 4.5a3.5 3.5 0 0 1 0 7M18 14.5c2.2.6 3.5 2.4 3.5 5.5" />
            </Feature>
          </ul>
        </section>
      </div>
    </main>
  );
}
