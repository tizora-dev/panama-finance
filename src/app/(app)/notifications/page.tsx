import type { Metadata } from "next";
import { NotificationsView } from "@/components/notifications-view";
import { requireSession } from "@/lib/auth";
import { loadNotifications } from "@/lib/notifications/visible";

export const metadata: Metadata = { title: "Notifications" };

export const dynamic = "force-dynamic";

export default async function NotificationsPage() {
  const session = await requireSession();
  return <NotificationsView items={await loadNotifications(session)} />;
}
