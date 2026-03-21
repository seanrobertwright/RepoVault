interface ResolvedUrl {
  href: string;
  isInternal: boolean;
}

export function resolveNotificationUrl(
  subjectUrl: string | null,
  subjectType: string,
  repoFullName: string
): ResolvedUrl {
  if (!subjectUrl) {
    return { href: `/${repoFullName}`, isInternal: true };
  }

  const apiPattern = /\/repos\/([^/]+)\/([^/]+)\/(pulls|issues|commits)\/(.+)$/;
  const match = subjectUrl.match(apiPattern);

  if (!match) {
    return { href: `/${repoFullName}`, isInternal: true };
  }

  const [, owner, repo, resourceType, id] = match;

  switch (resourceType) {
    case "pulls":
      return { href: `/${owner}/${repo}/pulls/${id}`, isInternal: true };
    case "issues":
      return {
        href: `https://github.com/${owner}/${repo}/issues/${id}`,
        isInternal: false,
      };
    case "commits":
      return { href: `/${owner}/${repo}`, isInternal: true };
    default:
      return { href: `/${repoFullName}`, isInternal: true };
  }
}

export function getReasonMessage(
  reason: string,
  subjectType: string
): string {
  const typeLabel =
    subjectType === "PullRequest"
      ? "PR"
      : subjectType === "Issue"
        ? "issue"
        : subjectType.toLowerCase();

  switch (reason) {
    case "review_requested":
      return `You were asked to review this ${typeLabel}`;
    case "mention":
      return `You were mentioned in this ${typeLabel}`;
    case "assign":
      return `You were assigned to this ${typeLabel}`;
    case "author":
      return `You authored this ${typeLabel}`;
    case "subscribed":
      return `You're subscribed to this ${typeLabel}`;
    case "comment":
      return `Someone commented on this ${typeLabel}`;
    case "state_change":
      return `This ${typeLabel} was updated`;
    case "team_mention":
      return `Your team was mentioned in this ${typeLabel}`;
    case "security_alert":
      return "Security alert detected";
    default:
      return `Activity on this ${typeLabel}`;
  }
}
