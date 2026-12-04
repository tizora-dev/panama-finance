import type { NextRequest } from "next/server";
import { getSession } from "@/lib/auth";
import { ensurePenaltiesUpToDate } from "@/lib/penalties/accrue";
import { reportFileName } from "@/lib/reports/format";
import { buildReport } from "@/lib/reports/load";
import { parseReportParams } from "@/lib/reports/params";
import { toPdf } from "@/lib/reports/pdf";
import { toXlsx } from "@/lib/reports/xlsx";

// Downloads a report as an Excel file or a PDF. The same rules as on the screen apply: the Owner of a
// company runs its reports; an Agent may only download the statement of a customer assigned to them.

export const dynamic = "force-dynamic";

function problem(message: string, status: number) {
  return new Response(message, {
    status,
    headers: { "Content-Type": "text/plain; charset=utf-8" },
  });
}

export async function GET(request: NextRequest) {
  const session = await getSession();
  if (!session) return problem("Please sign in again.", 401);

  const params = parseReportParams(request.nextUrl.searchParams);
  if (!params) return problem("This report does not exist.", 400);
  const format = request.nextUrl.searchParams.get("format") === "xlsx" ? "xlsx" : "pdf";

  // Penalties are brought up to date, so the amounts are current.
  await ensurePenaltiesUpToDate(session.companies.map((company) => company.id));
  const built = await buildReport(session, params);
  if (!built.ok) return problem(built.error, 403);

  const name = reportFileName(built.doc.title, built.doc.generatedOn, built.doc.fileTag);
  if (format === "xlsx") {
    const file = await toXlsx(built.doc);
    return new Response(new Uint8Array(file), {
      headers: {
        "Content-Type": "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
        "Content-Disposition": `attachment; filename="${name}.xlsx"`,
        "Cache-Control": "no-store",
      },
    });
  }
  return new Response(new Uint8Array(toPdf(built.doc)), {
    headers: {
      "Content-Type": "application/pdf",
      "Content-Disposition": `attachment; filename="${name}.pdf"`,
      "Cache-Control": "no-store",
    },
  });
}
