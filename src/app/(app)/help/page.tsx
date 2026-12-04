import type { Metadata } from "next";
import { HelpView } from "@/components/help-view";
import { requireSession } from "@/lib/auth";

export const metadata: Metadata = { title: "Help and FAQ" };

export const dynamic = "force-dynamic";

export default async function HelpPage() {
  // Everyone who is signed in can read the help; what they see depends on their role in the chosen company.
  await requireSession();
  return <HelpView />;
}
