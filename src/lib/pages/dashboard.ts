import type { DashboardPageData } from "@/components/dashboard/dashboard-home";
import { loadRepoCards } from "./repo-cards";

/** What the dashboard shows for this user: their saved repos, most recent activity first. */
export async function loadDashboardPage(userId: string): Promise<DashboardPageData> {
  return { initialRepos: await loadRepoCards(userId) };
}
