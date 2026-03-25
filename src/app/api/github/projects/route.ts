import { NextResponse } from "next/server";
import { withGitHubSession } from "@/lib/with-github-session";

interface ProjectV2Item {
  id: string;
  type: string;
  content: {
    title?: string;
    number?: number;
    state?: string;
    url?: string;
    body?: string;
  } | null;
  fieldValues: {
    nodes: Array<{
      text?: string;
      name?: string;
      date?: string;
      field?: { name: string };
    }>;
  };
}

interface ProjectV2Node {
  id: string;
  title: string;
  shortDescription: string | null;
  url: string;
  closed: boolean;
  number: number;
  items: {
    nodes: ProjectV2Item[];
  };
}

interface GraphQLResponse {
  repository: {
    projectsV2: {
      nodes: ProjectV2Node[];
    };
  };
}

const PROJECTS_QUERY = `
  query($owner: String!, $repo: String!) {
    repository(owner: $owner, name: $repo) {
      projectsV2(first: 10, orderBy: { field: UPDATED_AT, direction: DESC }) {
        nodes {
          id
          title
          shortDescription
          url
          closed
          number
          items(first: 50) {
            nodes {
              id
              type
              content {
                ... on Issue { title number state url }
                ... on PullRequest { title number state url }
                ... on DraftIssue { title body }
              }
              fieldValues(first: 10) {
                nodes {
                  ... on ProjectV2ItemFieldTextValue { text field { ... on ProjectV2FieldCommon { name } } }
                  ... on ProjectV2ItemFieldSingleSelectValue { name field { ... on ProjectV2FieldCommon { name } } }
                  ... on ProjectV2ItemFieldDateValue { date field { ... on ProjectV2FieldCommon { name } } }
                }
              }
            }
          }
        }
      }
    }
  }
`;

export const GET = withGitHubSession(async (req, octokit) => {
  const owner = req.nextUrl.searchParams.get("owner");
  const repo = req.nextUrl.searchParams.get("repo");
  if (!owner || !repo) {
    return NextResponse.json({ error: "owner and repo required" }, { status: 400 });
  }

  try {
    const data = await octokit.graphql<GraphQLResponse>(PROJECTS_QUERY, { owner, repo });

    const projects = data.repository.projectsV2.nodes.map((project) => {
      const items = project.items.nodes.map((item) => {
        // Extract the Status field value if present
        let status = "No Status";
        for (const fv of item.fieldValues.nodes) {
          if (fv.field?.name === "Status" && fv.name) {
            status = fv.name;
            break;
          }
        }

        return {
          id: item.id,
          type: item.type,
          title: item.content?.title || "Untitled",
          number: item.content?.number,
          state: item.content?.state,
          url: item.content?.url,
          status,
        };
      });

      return {
        id: project.id,
        title: project.title,
        description: project.shortDescription,
        url: project.url,
        closed: project.closed,
        number: project.number,
        items,
      };
    });

    return NextResponse.json({ projects, scopeError: false });
  } catch (err: unknown) {
    // Check for GraphQL permission/scope errors
    const message = err instanceof Error ? err.message : String(err);
    if (
      message.includes("Resource not accessible") ||
      message.includes("read:project") ||
      message.includes("insufficient")
    ) {
      return NextResponse.json({ projects: [], scopeError: true });
    }
    // Other GraphQL errors - return empty gracefully
    console.error("[projects] GraphQL error:", message);
    return NextResponse.json({ projects: [], scopeError: false });
  }
});
