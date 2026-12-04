import { describe, expect, it } from "vitest";
import { receiptPdf, slipPdf } from "@/lib/payments/receipt-pdf";
import { buildReceiptSlip, receiptMessage } from "@/lib/payments/receipt-slip";
import { whatsappUrl } from "@/lib/phone";

const input = {
  status: "CONFIRMED" as const,
  isOpening: false,
  receiptNumber: "R-08",
  paidAtText: "10 Nov 2026, 10:30 am",
  loanCode: "CL-04",
  companyName: "PANAMA Finance",
  customer: {
    name: "Dinesh Mehta",
    code: "C-04",
    mobile: "98250 11004",
    identification: "8-123-456",
    address: "12 Station Road",
    area: "Paldi",
    landmark: null,
    postalCode: "380007",
    referenceName: "Nita Mehta",
    referenceMobile: "98250 22004",
    referenceRelation: "Sister",
    referenceIdentification: "8-654-321",
  },
  amountPaise: 20000,
  position: {
    totalReceivedPaise: 25000,
    outstandingPaise: 178080,
    overduePaise: 5000,
    nextDueDate: "2027-01-20",
    nextDuePaise: 15000,
    paidCount: 0,
    totalCount: 14,
  },
};

const pages = (slip: ReturnType<typeof buildReceiptSlip>) => {
  const text = Buffer.from(receiptPdf(slip)).toString("latin1");
  expect(text.startsWith("%PDF")).toBe(true);
  return text.match(/\/Type \/Page\b/g)?.length;
};

describe("payment slip", () => {
  it("shows who paid, who referred them and where the loan stands", () => {
    const slip = buildReceiptSlip(input);
    expect(slip.heading.map((row) => row.label)).toEqual(["Receipt No.", "Date", "Loan No."]);
    expect(slip.customer.lines).toContain("Cédula number: 8-123-456");
    expect(slip.reference.title).toBe("Referred by: Nita Mehta");
    expect(slip.reference.lines).toContain("Relation: Sister");
    expect(slip.rows.map((row) => row.label)).toEqual([
      "Total received on this loan",
      "Balance outstanding today",
      "Of which overdue",
      "Next instalment due",
      "Instalments paid",
    ]);
  });

  it("keeps every detail line, with a dash where nothing was filled in", () => {
    const slip = buildReceiptSlip({
      ...input,
      customer: {
        ...input.customer,
        address: null,
        identification: null,
        referenceName: null,
        referenceMobile: null,
        referenceRelation: null,
        referenceIdentification: null,
      },
      position: { ...input.position, overduePaise: 0, nextDueDate: null },
    });
    expect(slip.customer.lines).toContain("Address: -");
    expect(slip.customer.lines).toContain("Cédula number: -");
    expect(slip.reference).toEqual({
      title: "Referred by: -",
      lines: ["Relation: -", "Mobile: -", "Cédula number: -"],
    });
    expect(slip.rows.map((row) => row.label)).not.toContain("Of which overdue");
    expect(slip.rows.find((row) => row.label === "Next instalment due")?.value).toBe("None");
  });

  it("warns when the money does not count", () => {
    expect(buildReceiptSlip(input).warning).toBeNull();
    expect(buildReceiptSlip({ ...input, status: "PENDING" }).warning).toContain("AWAITING");
    expect(buildReceiptSlip({ ...input, isOpening: true }).warning).toContain("Opening");
  });

  it("stays on one page, even with long details and a warning", () => {
    expect(pages(buildReceiptSlip(input))).toBe(1);
    const long = "A very long address line that has to wrap more than once ".repeat(3);
    expect(
      pages(
        buildReceiptSlip({
          ...input,
          status: "PENDING",
          customer: { ...input.customer, address: long, landmark: long },
        }),
      ),
    ).toBe(1);
  });
});

describe("sending on WhatsApp", () => {
  it("adds the country code the number needs", () => {
    expect(whatsappUrl("+507 6123-4567", "Hi")).toBe("https://wa.me/50761234567?text=Hi");
    expect(whatsappUrl("6123-4567", "Hi")).toContain("wa.me/50761234567?");
    expect(whatsappUrl("98250 11004", "Hi")).toContain("wa.me/919825011004?");
    expect(whatsappUrl("123", "Hi")).toBeNull();
  });

  it("writes the receipt as a message, with the warning when there is one", () => {
    const message = receiptMessage(buildReceiptSlip({ ...input, status: "PENDING" }));
    expect(message).toContain("Amount received: $200.00");
    expect(message).toContain("AWAITING CONFIRMATION");
    expect(message).not.toContain("Cédula");
  });
});

describe("a slip with many lines", () => {
  it("stays on one page", () => {
    const long = "A long value that has to run onto a second line of the slip ".repeat(2);
    const base = buildReceiptSlip(input);
    const pdf = slipPdf({
      ...base,
      title: "APPLIANCE SLIP",
      partyTitle: "CUSTOMER",
      amountLabel: "AMOUNT FINANCED",
      rows: Array.from({ length: 8 }, (_, index) => ({
        label: `Line ${index + 1}`,
        value: index < 3 ? long : "$100.00",
      })),
    });
    const text = Buffer.from(pdf).toString("latin1");
    expect(text.match(/\/Type \/Page\b/g)?.length).toBe(1);
  });
});
