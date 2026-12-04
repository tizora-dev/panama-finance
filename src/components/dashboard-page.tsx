"use client";

import { DashboardView, type CompanyStats } from "@/components/dashboard-view";
import { useCompany } from "@/components/company-context";

const empty: CompanyStats = {
  messages: [],
  greeting: "Welcome",
  dateText: "",
  customers: { total: 0, newThisMonth: 0 },
  daily: [],
  loans: {
    collectedTodayPaise: 0,
    collectedTodayCount: 0,
    expectedTodayPaise: 0,
    todayWeekday: 0,
    byDay: [],
    activeLoans: 0,
    activeAppliance: 0,
    outstandingPaise: 0,
    overduePaise: 0,
    overdueCustomers: 0,
    overdueAccounts: 0,
    needsCollection: 0,
    principalPaise: 0,
    interestPaise: 0,
    penaltyPaise: 0,
    longOverdueAccounts: 0,
    longOverduePaise: 0,
    pendingActions: 0,
    attention: [],
  },
  recentPayments: [],
};

/** Picks the selected company's figures. */
export function DashboardPage({
  stats,
  username,
  displayName,
}: {
  stats: Record<string, CompanyStats>;
  username: string;
  displayName: string;
}) {
  const { company } = useCompany();
  return (
    <DashboardView
      companyName={company.name}
      stats={stats[company.slug] ?? empty}
      role={company.role}
      permissions={company.permissions}
      username={username}
      displayName={displayName}
    />
  );
}
