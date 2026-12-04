import { config } from "dotenv";
import { PrismaMariaDb } from "@prisma/adapter-mariadb";
import { PrismaClient } from "../src/generated/prisma/client";

config({ path: ".env.local", quiet: true });

// One-time helper for the move to "agents see assigned customers only".
// Assigns every customer that has no active assignment to the given agent, inside the companies
// where that agent has access. Usage: npx tsx scripts/assign-existing-customers.ts <agent-username>
// Safe to run again: customers that already have an assignment are skipped.

async function main() {
  const username = process.argv[2]?.trim().toLowerCase();
  if (!username) throw new Error("Give the agent's username, for example: agent123");

  const adapter = new PrismaMariaDb({
    host: process.env.DB_HOST || "localhost",
    port: Number(process.env.DB_PORT || 3306),
    user: process.env.DB_USERNAME,
    password: process.env.DB_PASSWORD || undefined,
    database: process.env.DB_NAME,
    connectionLimit: 2,
  });
  const db = new PrismaClient({ adapter });
  try {
    const agent = await db.user.findUnique({
      where: { username },
      include: { memberships: { where: { isActive: true, role: "AGENT" } } },
    });
    if (!agent) throw new Error(`No user named ${username}`);
    if (agent.memberships.length === 0) throw new Error(`${username} is not an agent anywhere`);

    // Whoever owns the company is recorded as having made the assignment.
    for (const membership of agent.memberships) {
      const owner = await db.companyMembership.findFirst({
        where: { companyId: membership.companyId, role: "OWNER", isActive: true },
      });
      if (!owner) continue;
      const customers = await db.customer.findMany({
        where: { companyId: membership.companyId, assignments: { none: { endedAt: null } } },
        select: { id: true },
      });
      if (customers.length === 0) continue;
      await db.customerAssignment.createMany({
        data: customers.map((customer) => ({
          companyId: membership.companyId,
          customerId: customer.id,
          agentId: agent.id,
          assignedById: owner.userId,
        })),
      });
      console.log(
        `${membership.companyId}: assigned ${customers.length} customer(s) to ${username}`,
      );
    }
  } finally {
    await db.$disconnect();
  }
}

main().catch((error) => {
  console.error(error instanceof Error ? error.message : error);
  process.exit(1);
});
