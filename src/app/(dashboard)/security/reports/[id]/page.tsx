import { notFound } from "next/navigation";
import { auth } from "@/lib/auth";
import { ReportDetailClient } from "@/components/security/report-detail-client";

export default async function ReportDetailPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const session = await auth();
  if (!session?.user?.id) {
    return notFound();
  }

  const { id } = await params;

  return <ReportDetailClient reportId={id} />;
}
