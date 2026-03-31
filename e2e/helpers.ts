import { type Page } from "@playwright/test";

export async function waitForApp(page: Page) {
  await page.waitForLoadState("networkidle");
}

export async function navigateToRepo(
  page: Page,
  owner: string,
  repo: string,
  tab?: string
) {
  const path = tab ? `/${owner}/${repo}/${tab}` : `/${owner}/${repo}`;
  await page.goto(path);
  await waitForApp(page);
}
