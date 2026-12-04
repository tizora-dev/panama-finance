"use server";

import argon2 from "argon2";
import { revalidatePath } from "next/cache";
import { z } from "zod";
import { getSession } from "@/lib/auth";
import { db } from "@/lib/db";
import {
  checkNewPassword,
  checkUsername,
  LOCK_MINUTES,
  MAX_FAILED_ATTEMPTS,
  normaliseUsername,
} from "@/lib/password-rules";

// Someone changes their OWN sign-in details: the password, and (an Owner only) the username. They must
// know the current password; wrong guesses count towards the same lock-out as signing in, so this cannot
// be used to guess a password. They stay signed in (the session follows the person, not the username).

type Result =
  { ok: true; usernameChanged: boolean; passwordChanged: boolean } | { ok: false; error: string };

const schema = z.object({
  current: z.string().max(200),
  /** The username wanted (the same one as now means "no change"). */
  username: z.string().max(60).optional(),
  /** Empty means "keep the password". */
  next: z.string().max(200),
  confirm: z.string().max(200),
});

export async function changeOwnLogin(input: unknown): Promise<Result> {
  const session = await getSession();
  if (!session) return { ok: false, error: "Please sign in again." };

  const parsed = schema.safeParse(input);
  if (!parsed.success) return { ok: false, error: "Check the form and try again." };
  const { current, next, confirm } = parsed.data;

  const user = await db.user.findUnique({ where: { id: session.userId } });
  if (!user || !user.isActive) return { ok: false, error: "Please sign in again." };

  const isOwner = session.companies.some((company) => company.role === "OWNER");
  const wantedUsername =
    parsed.data.username === undefined ? user.username : normaliseUsername(parsed.data.username);
  const usernameChange = wantedUsername !== user.username;
  const passwordChange = next !== "" || confirm !== "";

  if (!usernameChange && !passwordChange) {
    return { ok: false, error: "Change the username or enter a new password." };
  }
  if (usernameChange) {
    if (!isOwner) return { ok: false, error: "Only the Owner can change the username." };
    const problem = checkUsername(wantedUsername);
    if (problem) return { ok: false, error: problem };
  }
  if (!current) return { ok: false, error: "Enter your current password." };
  if (passwordChange) {
    const problem = checkNewPassword(current, next, confirm);
    if (problem) return { ok: false, error: problem };
  }

  if (user.lockedUntil && user.lockedUntil > new Date()) {
    const minutes = Math.ceil((user.lockedUntil.getTime() - Date.now()) / 60_000);
    return { ok: false, error: `Too many wrong tries. Try again in ${minutes} minute(s).` };
  }

  const right = await argon2.verify(user.passwordHash, current).catch(() => false);
  if (!right) {
    const failed = user.failedLoginCount + 1;
    const lock = failed >= MAX_FAILED_ATTEMPTS;
    await db.$transaction([
      db.user.update({
        where: { id: user.id },
        data: {
          failedLoginCount: lock ? 0 : failed,
          lockedUntil: lock ? new Date(Date.now() + LOCK_MINUTES * 60_000) : null,
        },
      }),
      db.auditLog.create({
        data: {
          actorUserId: user.id,
          action: "auth.password_change_failed",
          outcome: "FAILURE",
          entityType: "user",
          entityId: user.id,
          details: JSON.stringify({ username: user.username }),
        },
      }),
    ]);
    return { ok: false, error: "The current password is not correct." };
  }

  // Someone else already has that username?
  if (usernameChange) {
    const taken = await db.user.findUnique({
      where: { username: wantedUsername },
      select: { id: true },
    });
    if (taken) return { ok: false, error: "That username is already taken." };
  }

  const data: {
    username?: string;
    passwordHash?: string;
    failedLoginCount: number;
    lockedUntil: null;
    mustChangePassword?: boolean;
  } = {
    failedLoginCount: 0,
    lockedUntil: null,
  };
  if (usernameChange) data.username = wantedUsername;
  if (passwordChange) {
    data.passwordHash = await argon2.hash(next, { type: argon2.argon2id });
    data.mustChangePassword = false;
  }

  try {
    await db.$transaction([
      db.user.update({ where: { id: user.id }, data }),
      ...(usernameChange
        ? [
            db.auditLog.create({
              data: {
                actorUserId: user.id,
                action: "auth.username_changed",
                entityType: "user",
                entityId: user.id,
                details: JSON.stringify({ from: user.username, to: wantedUsername }),
              },
            }),
          ]
        : []),
      ...(passwordChange
        ? [
            db.auditLog.create({
              data: {
                actorUserId: user.id,
                action: "auth.password_changed",
                entityType: "user",
                entityId: user.id,
                details: JSON.stringify({
                  username: usernameChange ? wantedUsername : user.username,
                }),
              },
            }),
          ]
        : []),
    ]);
  } catch (error) {
    // Two people choosing the same name at the same moment.
    const clash =
      typeof error === "object" && error !== null && "code" in error && error.code === "P2002";
    if (clash) return { ok: false, error: "That username is already taken." };
    throw error;
  }

  revalidatePath("/", "layout");
  return { ok: true, usernameChanged: usernameChange, passwordChanged: passwordChange };
}
