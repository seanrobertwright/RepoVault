import { createFileRoute } from "@tanstack/react-router";
import { ReportDetailClient } from "@/components/security/report-detail-client";

export const Route = createFileRoute("/_dashboard/security/reports/$id")({
  component: ReportPage,
});

function ReportPage() {
  const { id } = Route.useParams();
  // Start afresh for each report: the page holds notes the user is still typing.
  return <ReportDetailClient key={id} reportId={id} />;
}
