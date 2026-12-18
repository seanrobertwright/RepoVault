import type { ComparableRepo, ComparePage, ComparisonSummary } from "@/generated/api-types";

/** How many repos can be compared at once. The compare API has the same limit. */
export const MAX_COMPARED_REPOS = 4;

/** A repo the compare page can show: one the user saved, or one only GitHub has. */
export type CompareRepoData = ComparableRepo;

export type SavedComparison = ComparisonSummary;

/**
 * What the compare page needs from the database, which `GET /api/pages/compare`
 * returns. Its other props come from the address.
 */
export type ComparePageData = ComparePage;
