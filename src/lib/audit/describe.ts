// Turns an audit-log row into words a person can read. Pure: no database, no browser.
// The log itself stores a short action name ("payment.confirmed") and some details as JSON; here that
// becomes a title ("Payment confirmed") and a sentence ("R-1001: $2,752.00 on CL-1001").

import { decimalToPaise, formatPaise } from "@/lib/money";

export type AuditGroup =
  "signin" | "customers" | "loans" | "payments" | "penalties" | "followups" | "agents" | "settings";

export const auditGroupLabels: Record<AuditGroup, string> = {
  signin: "Sign-ins",
  customers: "Customers",
  loans: "Loans and appliance accounts",
  payments: "Payments",
  penalties: "Penalties",
  followups: "Follow-ups",
  agents: "Agents and access",
  settings: "Settings and companies",
};

/** Which group an action belongs to. */
export function groupOf(action: string): AuditGroup | null {
  if (action.startsWith("auth.")) return "signin";
  if (action.startsWith("customer.")) return "customers";
  if (action.startsWith("loan.")) return "loans";
  if (action.startsWith("payment.")) return "payments";
  if (action.startsWith("penalty."))
    return action === "penalty.rule_changed" ? "settings" : "penalties";
  if (action.startsWith("followup.")) return "followups";
  if (action.startsWith("agent.")) return "agents";
  if (["company.", "notifications.", "message."].some((start) => action.startsWith(start)))
    return "settings";
  return null;
}

/** The action names of a group, as address-start patterns for the database query. */
export function prefixesOf(group: AuditGroup): string[] {
  switch (group) {
    case "signin":
      return ["auth."];
    case "customers":
      return ["customer."];
    case "loans":
      return ["loan."];
    case "payments":
      return ["payment."];
    case "penalties":
      return ["penalty.accrued", "penalty.waived"];
    case "followups":
      return ["followup."];
    case "agents":
      return ["agent."];
    case "settings":
      return ["company.", "notifications.", "message.", "penalty.rule_changed"];
  }
}

const titles: Record<string, string> = {
  "auth.login": "Signed in",
  "auth.login_failed": "Failed sign-in",
  "auth.login_blocked": "Sign-in blocked (too many tries)",
  "auth.login_wrong_role": "Sign-in refused (wrong login type)",
  "auth.password_changed": "Password changed",
  "auth.username_changed": "Username changed",
  "auth.password_change_failed": "Password change failed (wrong current password)",
  "customer.created": "Customer added",
  "customer.updated": "Customer changed",
  "customer.deleted": "Customer deleted",
  "loan.created": "Account created",
  "loan.closed": "Loan closed",
  "loan.notes_updated": "Loan notes changed",
  "loan.penalty_terms_changed": "Penalty terms changed",
  "loan.restructured": "Loan restructured",
  "loan.topped_up": "Loan refinanced",
  "loan.settled": "Loan settled",
  "loan.written_off": "Loan written off",
  "loan.write_off_reversed": "Write-off reversed",
  "loan.document_added": "Document added",
  "loan.document_removed": "Document removed",
  "payment.proof_added": "Payment proof added",
  "payment.proof_removed": "Payment proof removed",
  "payment.created": "Payment received",
  "payment.entered_pending": "Payment entered (awaiting confirmation)",
  "payment.confirmed": "Payment confirmed",
  "payment.rejected": "Payment rejected",
  "payment.reversed": "Payment reversed",
  "penalty.accrued": "Penalty charged",
  "penalty.waived": "Penalty waived",
  "penalty.rule_changed": "Penalty rule changed",
  "followup.created": "Follow-up added",
  "followup.done": "Follow-up done",
  "followup.cancelled": "Follow-up cancelled",
  "agent.created": "Agent added",
  "agent.deleted": "Agent deleted",
  "agent.activated": "Agent switched on",
  "agent.deactivated": "Agent switched off",
  "agent.password_reset": "Agent password reset",
  "agent.access_granted": "Company access given",
  "agent.access_revoked": "Company access removed",
  "agent.assignments_changed": "Customers assigned changed",
  "agent.permissions_changed": "Agent permissions changed",
  "company.created": "Company added",
  "company.updated": "Company details changed",
  "notifications.settings_changed": "Notification settings changed",
  "message.created": "Message saved",
  "message.updated": "Message changed",
  "message.deleted": "Message deleted",
};

type Details = Record<string, unknown>;

function parse(details: string | null): Details {
  if (!details) return {};
  try {
    const value: unknown = JSON.parse(details);
    return value && typeof value === "object" && !Array.isArray(value) ? (value as Details) : {};
  } catch {
    return {};
  }
}

const text = (value: unknown): string =>
  typeof value === "string" || typeof value === "number" ? String(value) : "";

/** "2752.00" -> "$2,752.00". Empty when it is not an amount. */
function money(value: unknown): string {
  const raw = text(value);
  return /^-?\d+(\.\d+)?$/.test(raw) ? formatPaise(decimalToPaise(raw)) : "";
}

const methodNames: Record<string, string> = {
  CASH: "cash",
  BANK_TRANSFER: "bank transfer",
  ONLINE: "online",
  CHEQUE: "cheque",
};

const fieldNames: Record<string, string> = {
  name: "name",
  mobile: "mobile",
  address: "address",
  area: "town / area",
  landmark: "landmark",
  postalCode: "PIN / ZIP code",
  identification: "identification",
  referenceName: "reference name",
  referenceMobile: "reference mobile",
  status: "status",
  notes: "notes",
};

const join = (...parts: string[]) => parts.filter(Boolean).join(" ");
const because = (reason: unknown) => (text(reason) ? ` Reason: ${text(reason)}.` : "");

export function describeAudit(
  action: string,
  detailsText: string | null,
  outcome: string,
): { title: string; summary: string } {
  const d = parse(detailsText);
  const title = titles[action] ?? action;
  const who = text(d.username);
  let summary = "";

  switch (action) {
    case "auth.login":
      summary = join(who, d.loginAs === "OWNER" ? "signed in as Owner." : "signed in as Agent.");
      break;
    case "auth.login_failed":
      summary = who ? `Wrong username or password for ${who}.` : "Wrong username or password.";
      break;
    case "auth.login_blocked":
      summary = `${who || "This user"} tried to sign in while locked out.`;
      break;
    case "auth.username_changed":
      summary = `${text(d.from)} is now ${text(d.to)}.`;
      break;
    case "auth.password_changed":
      summary = `${who} changed their own password.`;
      break;
    case "auth.password_change_failed":
      summary = `${who} gave a wrong current password.`;
      break;
    case "auth.login_wrong_role":
      summary = `${who} tried to sign in as ${d.loginAs === "OWNER" ? "Owner" : "Agent"} but is not.`;
      break;

    case "customer.created":
      summary = join(text(d.name), text(d.code) ? `(${text(d.code)})` : "");
      break;
    case "customer.updated": {
      const changes =
        d.changes && typeof d.changes === "object" ? Object.keys(d.changes as Details) : [];
      summary = `${text(d.code)}: changed ${changes.map((key) => fieldNames[key] ?? key).join(", ") || "details"}.`;
      break;
    }
    case "customer.deleted":
      summary = join(text(d.name), text(d.code) ? `(${text(d.code)})` : "");
      break;

    case "loan.created": {
      const appliance =
        d.appliance && typeof d.appliance === "object" ? (d.appliance as Details) : null;
      summary = join(
        `${text(d.code)}:`,
        appliance ? `${text(appliance.name)} (${text(appliance.category)}), financed` : "loan of",
        money(d.principal),
        text(d.instalments) ? `in ${text(d.instalments)} instalments.` : "",
      );
      break;
    }
    case "loan.closed":
      summary = join(`${text(d.code)} closed.`, because(d.reason).trim());
      break;
    case "loan.notes_updated":
      summary = `${text(d.code)}: notes were edited.`;
      break;
    case "loan.penalty_terms_changed":
      summary = join(
        `${text(d.loan)}:`,
        d.choice === "company"
          ? "back to the company penalty rule."
          : d.choice === "none"
            ? "no penalty on this loan."
            : "its own penalty terms.",
        because(d.reason).trim(),
      );
      break;
    case "loan.restructured":
      summary = join(
        d.fromInstalment
          ? `From instalment #${text(d.fromInstalment)}: ${money(d.instalment)} an instalment on ${money(d.outstandingPrincipal)} principal.`
          : `New schedule of ${text(d.newInstalments)} instalments on ${money(d.outstandingPrincipal)} principal.`,
        because(d.reason).trim(),
      );
      break;
    case "loan.topped_up":
      summary = join(
        `${money(d.amount)} added; principal is now ${money(d.newPrincipal)}.`,
        d.instalment ? `Instalment changed to ${money(d.instalment)}.` : "",
      );
      break;
    case "loan.settled":
      summary = join(
        d.receiptNumber
          ? `${text(d.code)}: ${money(d.owed)} owed, paid off with ${money(d.agreed)} (${money(d.waived)} discount, receipt ${text(d.receiptNumber)}).`
          : `${text(d.code)}: ${money(d.owed)} owed, settled for ${money(d.agreed)} as ${text(d.newCode)}.`,
        because(d.reason).trim(),
      );
      break;
    case "loan.written_off":
      summary = join(`${money(d.total)} written off.`, because(d.reason).trim());
      break;
    case "loan.write_off_reversed":
      summary = join(`${money(d.total)} brought back.`, because(d.reason).trim());
      break;

    case "loan.document_added":
    case "loan.document_removed":
      summary = `${text(d.code)}: ${text(d.label)} (${text(d.fileName)}).`;
      break;
    case "payment.proof_added":
    case "payment.proof_removed":
      summary = `${text(d.receiptNumber)} on ${text(d.loan)}: ${text(d.fileName)}.`;
      break;
    case "payment.created":
    case "payment.entered_pending":
      summary = join(
        `${text(d.receiptNumber)}:`,
        money(d.amount),
        `on ${text(d.loan)}`,
        d.method ? `by ${methodNames[text(d.method)] ?? text(d.method)}` : "",
        text(d.reference) ? `(ref ${text(d.reference)}).` : ".",
      ).replace(" .", ".");
      if (d.interestWaived) summary += ` Interest waived: ${money(d.interestWaived)}.`;
      break;
    case "payment.confirmed":
      summary = `${text(d.receiptNumber)}: ${money(d.amount)} on ${text(d.loan)} counted on the loan.`;
      break;
    case "payment.rejected":
      summary = join(
        `${text(d.receiptNumber)}: ${money(d.amount)} on ${text(d.loan)}.`,
        because(d.reason).trim(),
      );
      break;
    case "payment.reversed":
      summary = join(
        `${text(d.receiptNumber)}: ${money(d.amount)} on ${text(d.loan)} taken back.`,
        because(d.reason).trim(),
      );
      break;

    case "penalty.accrued":
      summary = `${money(d.total)} charged on ${text(d.instalments)} instalment${d.instalments === 1 ? "" : "s"} (${text(d.day)}).`;
      break;
    case "penalty.waived":
      summary = join(
        `${text(d.loan)} instalment ${text(d.instalment)}: ${money(d.amount)} waived.`,
        because(d.reason).trim(),
      );
      break;
    case "penalty.rule_changed":
      summary = text(d.rule);
      break;

    case "followup.created":
      summary = join(`${text(d.customer)}: due ${text(d.dueDate)}.`, text(d.note));
      break;
    case "followup.done":
    case "followup.cancelled":
      summary = join(`${text(d.customer)}.`, text(d.outcome) ? `Outcome: ${text(d.outcome)}.` : "");
      break;

    case "agent.created":
      summary = join(text(d.name), who ? `(${who})` : "");
      break;
    case "agent.deleted":
      summary = join(
        text(d.name),
        who ? `(${who})` : "",
        `${text(d.customersUnassigned)} customers unassigned.`,
      );
      break;
    case "agent.assignments_changed":
      summary = `${who}: ${text(d.added)} customer(s) added, ${text(d.removed)} removed.`;
      break;
    case "company.created":
      summary = join(text(d.name), text(d.timezone) ? `(${text(d.timezone)})` : "");
      break;
    case "company.updated": {
      const after = d.after && typeof d.after === "object" ? (d.after as Details) : {};
      summary = text(after.name) ? `Now: ${text(after.name)}.` : "Details changed.";
      break;
    }
    case "message.created":
    case "message.updated":
    case "message.deleted":
      summary = text(d.title);
      break;
    case "notifications.settings_changed":
      summary = "Reminder days and on / off choices were updated.";
      break;
    default:
      summary = who;
  }

  if (outcome !== "SUCCESS" && !summary) summary = outcome === "DENIED" ? "Refused." : "Failed.";
  return { title, summary: summary.replace(/\s+/g, " ").trim() };
}
