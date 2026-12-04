import type { Metadata } from "next";
import { redirect } from "next/navigation";
import {
  NotificationSettingsForm,
  type NotificationSettingsValues,
} from "@/components/notification-settings-form";
import { requireSession } from "@/lib/auth";
import { db } from "@/lib/db";
import { loadNotificationSettings } from "@/lib/notifications/sync";

export const metadata: Metadata = { title: "Notification settings" };

export const dynamic = "force-dynamic";

export default async function NotificationSettingsPage() {
  const session = await requireSession();
  const owned = session.companies.filter((company) => company.role === "OWNER");
  if (owned.length === 0) redirect("/");

  const companies = await db.company.findMany({
    where: { id: { in: owned.map((company) => company.id) } },
    select: { id: true, slug: true },
  });

  const notifications: Record<string, NotificationSettingsValues> = {};
  for (const company of companies) {
    notifications[company.slug] = await loadNotificationSettings(company.id);
  }

  return <NotificationSettingsForm initial={notifications} />;
}
