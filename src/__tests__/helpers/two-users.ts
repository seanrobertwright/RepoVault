import type { Prisma, Repo } from "@/generated/prisma/client";
import { prisma } from "@/lib/prisma";
import { cleanupUser, ensureReady } from "./db";
import { signIn } from "./session";

export interface TestUser {
  userId: string;
  /** What this user's browser sends with every request. */
  headers: Headers;
}

/** Two signed-in users with GitHub accounts, and nothing saved yet. */
export async function signInTwoUsers(): Promise<{ ada: TestUser; bob: TestUser }> {
  await ensureReady();
  return { ada: await signIn("token-ada"), bob: await signIn("token-bob") };
}

export async function removeUsers(...users: TestUser[]): Promise<void> {
  for (const { userId } of users) await cleanupUser(userId);
}

let lastGithubId = 108_000_000;

/** Saves the repo `acme/<name>` for a user. */
export function saveRepo(
  { userId }: TestUser,
  name: string,
  data: Partial<Prisma.RepoUncheckedCreateInput> = {},
) {
  lastGithubId += 1;
  return prisma.repo.create({
    data: {
      githubId: lastGithubId,
      name,
      owner: "acme",
      fullName: `acme/${name}`,
      url: `https://github.com/acme/${name}`,
      description: `About ${name}`,
      userId,
      ...data,
    },
  });
}

export const PRIVATE_NOTES = "bob-private-notes";
export const PRIVATE_TAG = "bob-private-tag";
export const PRIVATE_COLLECTION = "bob-private-collection";

/** Saves a repo for a user with their own notes, tag and collection on it. */
export async function saveRepoWithPrivateData(user: TestUser, name: string) {
  const { userId } = user;
  const repo = await saveRepo(user, name, { notes: PRIVATE_NOTES, source: "fork" });
  const tag = await prisma.tag.create({
    data: { name: PRIVATE_TAG, userId, repoTags: { create: { repoId: repo.id } } },
  });
  const collection = await prisma.collection.create({
    data: {
      name: PRIVATE_COLLECTION,
      description: "Only for its owner",
      userId,
      repoCollections: { create: { repoId: repo.id } },
    },
  });
  return { repo, tag, collection };
}

/** What another user may see of a repo in an API response, written out field by field. */
export function publicDetailsOf(repo: Repo) {
  return {
    id: repo.id,
    githubId: repo.githubId,
    fullName: repo.fullName,
    name: repo.name,
    owner: repo.owner,
    description: repo.description,
    url: repo.url,
    homepage: repo.homepage,
    language: repo.language,
    stargazersCount: repo.stargazersCount,
    forksCount: repo.forksCount,
    openIssuesCount: repo.openIssuesCount,
    isArchived: repo.isArchived,
    isFork: repo.isFork,
    parentFullName: repo.parentFullName,
    lastActivityAt: repo.lastActivityAt,
    latestRelease: repo.latestRelease,
    latestReleaseAt: repo.latestReleaseAt,
    topics: repo.topics,
  };
}

/** Everything a user has saved, to compare before and after a request. */
export function savedData({ userId }: TestUser) {
  return prisma.user.findUniqueOrThrow({
    where: { id: userId },
    include: {
      repos: { include: { repoTags: true, repoCollections: true, projectRepos: true } },
      tags: true,
      collections: { include: { repoCollections: true } },
      comparisons: true,
      projects: { include: { projectRepos: true } },
    },
  });
}

export type Handler<Params> = (
  request: never,
  context: { params: Promise<Params> },
) => Promise<Response>;

/** The status and body of a response, which is what callers compare. */
export async function answer(response: Response) {
  return { status: response.status, body: await response.json() };
}
