// One entry point for the "New loan" preview and the server: picks flat or reducing-balance maths.

import { planReducing } from "@/lib/loans/reducing";
import { planLoan, type LoanPlan, type LoanPlanInput, type Result } from "@/lib/loans/schedule";

export type InterestMethod = "FLAT" | "REDUCING";

export type MethodPlanInput = LoanPlanInput & { interestMethod?: InterestMethod };

export function planLoanByMethod(input: MethodPlanInput): Result<LoanPlan> {
  if (input.interestMethod !== "REDUCING") return planLoan(input);
  return planReducing({
    principalPaise: input.principalPaise,
    rateText: input.interestValue,
    instalmentAmount: input.instalmentAmount ?? "",
    frequency: input.frequency,
    firstDueDate: input.firstDueDate,
    day1: input.day1,
    day2: input.day2,
    disbursementDate: input.disbursementDate,
  });
}
