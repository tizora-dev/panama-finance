// What a person may do inside one company.
//
// An Owner can do everything. A Collection Agent can always sign in and see the customers assigned
// to them; the Owner then chooses, for each agent, which of the actions below they get. The same
// checks run in the menu (what is shown), on the pages (what opens) and in the server actions
// (what is accepted), so hiding a button is never the only protection.

export const permissionKeys = [
  "addCustomers",
  "editCustomers",
  "enterPayments",
  "viewPayments",
  "useCollections",
  "addExistingLoans",
] as const;

export type PermissionKey = (typeof permissionKeys)[number];
export type Permissions = Record<PermissionKey, boolean>;

export const permissionLabels: Record<PermissionKey, { label: string; hint: string }> = {
  addCustomers: { label: "Add new customers", hint: "Customers they add are assigned to them." },
  editCustomers: {
    label: "Edit customer details",
    hint: "Name, mobile, address, notes and so on.",
  },
  enterPayments: { label: "Enter payments", hint: "Record money received and print receipts." },
  viewPayments: { label: "See payment history", hint: "The Payments page, receipts and history." },
  useCollections: { label: "Use the Collections list", hint: "Who to collect from today." },
  addExistingLoans: {
    label: "Add existing loans",
    hint: "Enter a loan given earlier, with the instalments already paid, for their customers.",
  },
};

export const allPermissions: Permissions = {
  addCustomers: true,
  editCustomers: true,
  enterPayments: true,
  viewPayments: true,
  useCollections: true,
  addExistingLoans: true,
};

/** What a new Collection Agent starts with: everything except adding loans, which the Owner chooses. */
export const defaultAgentPermissions: Permissions = { ...allPermissions, addExistingLoans: false };

type MembershipFlags = {
  role: "OWNER" | "AGENT";
  canAddCustomers: boolean;
  canEditCustomers: boolean;
  canEnterPayments: boolean;
  canViewPayments: boolean;
  canUseCollections: boolean;
  canAddExistingLoans: boolean;
};

/** The permissions a membership gives. Owners always get everything. */
export function permissionsOf(membership: MembershipFlags): Permissions {
  if (membership.role === "OWNER") return { ...allPermissions };
  return {
    addCustomers: membership.canAddCustomers,
    editCustomers: membership.canEditCustomers,
    enterPayments: membership.canEnterPayments,
    viewPayments: membership.canViewPayments,
    useCollections: membership.canUseCollections,
    addExistingLoans: membership.canAddExistingLoans,
  };
}

/** The database column values for a set of permissions. */
export function permissionColumns(permissions: Permissions) {
  return {
    canAddCustomers: permissions.addCustomers,
    canEditCustomers: permissions.editCustomers,
    canEnterPayments: permissions.enterPayments,
    canViewPayments: permissions.viewPayments,
    canUseCollections: permissions.useCollections,
    canAddExistingLoans: permissions.addExistingLoans,
  };
}
