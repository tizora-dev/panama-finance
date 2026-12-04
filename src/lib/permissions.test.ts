import { describe, expect, it } from "vitest";
import { allPermissions, permissionColumns, permissionsOf, permissionKeys } from "./permissions";

const agentFlags = {
  role: "AGENT" as const,
  canAddCustomers: false,
  canEditCustomers: true,
  canEnterPayments: true,
  canViewPayments: false,
  canUseCollections: true,
  canAddExistingLoans: false,
};

describe("permissions", () => {
  it("gives an Owner everything, whatever the flags say", () => {
    expect(
      permissionsOf({
        ...agentFlags,
        role: "OWNER",
        canAddCustomers: false,
        canEnterPayments: false,
      }),
    ).toEqual(allPermissions);
  });

  it("gives an Agent exactly what the Owner ticked", () => {
    expect(permissionsOf(agentFlags)).toEqual({
      addCustomers: false,
      editCustomers: true,
      enterPayments: true,
      viewPayments: false,
      useCollections: true,
      addExistingLoans: false,
    });
  });

  it("round-trips through the database columns", () => {
    const permissions = permissionsOf(agentFlags);
    expect(permissionsOf({ role: "AGENT", ...permissionColumns(permissions) })).toEqual(
      permissions,
    );
  });

  it("lists every permission once", () => {
    expect(new Set(permissionKeys).size).toBe(permissionKeys.length);
    expect(Object.keys(allPermissions).sort()).toEqual([...permissionKeys].sort());
  });
});
