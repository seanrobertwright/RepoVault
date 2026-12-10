import { redirect } from "next/navigation";
import { DashboardHome } from "@/components/dashboard/dashboard-home";
import { auth } from "@/lib/auth";
import { loadDashboardPage } from "@/lib/pages/dashboard";

export default async function DashboardPage() {
  const session = await auth();

  if (!session?.user?.id) {
    redirect("/login");
  }

  return <DashboardHome {...await loadDashboardPage(session.user.id)} />;
}
