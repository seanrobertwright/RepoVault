import { Octokit } from "octokit";
import { paginateGraphQL } from "@octokit/plugin-paginate-graphql";

/**
 * Octokit client with paginate-graphql plugin. Used for the GraphQL-only
 * bits of Phase 16 sync (per-commit PR enrichment, commit history cursor
 * pagination). REST-first bulk fetch remains via cachedGitHubFetch.
 */
const GraphQLOctokit = Octokit.plugin(paginateGraphQL);

export function githubGraphQL(token: string) {
  return new GraphQLOctokit({ auth: token });
}

export type GraphQLClient = ReturnType<typeof githubGraphQL>;
