import { prisma } from "./src/lib/prisma";
import { fetchRepoReadmeImage } from "./src/lib/github";

async function run() {
  try {
    const repoId = "cmmnx2lgq0006749nydgkwsy1"; // agency-swarm that failed
    
    console.log(`Fetching repo ${repoId}...`);
    const repo = await prisma.repo.findUnique({
      where: { id: repoId },
      include: { user: { include: { accounts: true } } }
    });

    if (!repo) {
      console.log("Repo not found");
      return;
    }

    console.log(`Repo: ${repo.owner}/${repo.name}`);
    console.log(`Current Cached Thumbnail URL: ${repo.thumbnailUrl}`);

    const githubAccount = repo.user.accounts.find(a => a.provider === "github");
    if (!githubAccount?.access_token) {
      console.log("No github token found on that user");
      return;
    }

    console.log("Fetching from GitHub API...");
    const url = await fetchRepoReadmeImage(githubAccount.access_token, repo.owner, repo.name);
    console.log(`Found Image URL: ${url}`);

  } catch (err) {
    console.error("Crash:", err);
  } finally {
    await prisma.$disconnect();
  }
}

run();
