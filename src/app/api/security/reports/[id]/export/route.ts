import { NextRequest, NextResponse } from "next/server";
import { auth } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { exportMarkdown } from "@/lib/security/export/markdown";

export async function GET(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  const session = await auth();
  if (!session?.user?.id) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const { id } = await params;
  const format = request.nextUrl.searchParams.get("format") || "md";

  const report = await prisma.securityReport.findFirst({
    where: { id, userId: session.user.id },
  });

  if (!report) {
    return NextResponse.json({ error: "Report not found" }, { status: 404 });
  }

  if (report.status !== "completed") {
    return NextResponse.json({ error: "Report is not yet completed" }, { status: 400 });
  }

  const filename = `security-report-${report.repoName.replace("/", "-")}-${report.id}`;

  switch (format) {
    case "md": {
      const md = exportMarkdown(report);
      return new NextResponse(md, {
        headers: {
          "Content-Type": "text/markdown",
          "Content-Disposition": `attachment; filename="${filename}.md"`,
        },
      });
    }
    case "pdf": {
      const { exportPdf } = await import("@/lib/security/export/pdf");
      const buffer = await exportPdf(report);
      return new NextResponse(new Uint8Array(buffer), {
        headers: {
          "Content-Type": "application/pdf",
          "Content-Disposition": `attachment; filename="${filename}.pdf"`,
        },
      });
    }
    case "docx": {
      const { exportDocx } = await import("@/lib/security/export/docx");
      const buffer = await exportDocx(report);
      return new NextResponse(new Uint8Array(buffer), {
        headers: {
          "Content-Type": "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
          "Content-Disposition": `attachment; filename="${filename}.docx"`,
        },
      });
    }
    default:
      return NextResponse.json({ error: "Invalid format. Use md, pdf, or docx." }, { status: 400 });
  }
}
