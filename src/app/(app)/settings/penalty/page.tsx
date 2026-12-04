import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { SettingsView, type PenaltyRuleForm } from "@/components/settings-view";
import { requireSession } from "@/lib/auth";
import { db } from "@/lib/db";
import { todayIn } from "@/lib/loans/summary";

export const metadata: Metadata = { title: "Late penalty" };

export const dynamic = "force-dynamic";

export default async function PenaltySettingsPage() {
  const session = await requireSession();
  // Settings are for Owners only.
  const owned = session.companies.filter((company) => company.role === "OWNER");
  if (owned.length === 0) redirect("/");

  const companies = await db.company.findMany({
    where: { id: { in: owned.map((company) => company.id) } },
    select: { id: true, slug: true, timezone: true, penaltyRule: true },
  });

  const rules: Record<string, PenaltyRuleForm> = {};
  for (const company of companies) {
    const rule = company.penaltyRule;
    rules[company.slug] = rule
      ? {
          enabled: rule.enabled,
          mode: rule.mode,
          fixedAmount: rule.fixedAmount.toString(),
          percentRate: rule.percentRate.toString(),
          graceDays: String(rule.graceDays),
          maxPerInstalment: rule.maxPerInstalment?.toString() ?? "",
          appliesFrom: rule.appliesFrom.toISOString().slice(0, 10),
          exists: true,
        }
      : {
          enabled: false,
          mode: "ONE_TIME_FIXED",
          fixedAmount: "",
          percentRate: "",
          graceDays: "0",
          maxPerInstalment: "",
          // A new rule starts today, so switching it on never penalises the past.
          appliesFrom: todayIn(company.timezone),
          exists: false,
        };
  }

  return <SettingsView rules={rules} />;
}
