import { NextResponse } from "next/server";
import { requireAuthWithToken } from "@/lib/auth";
import { fetchStarredRepos } from "@/lib/github";
import { importRepos } from "@/lib/import-repos";

export const maxDuration = 60; // Allow more time for API requests

export async function POST() {
  try {
    const session = await requireAuthWithToken();
    const stats = await importRepos(session, fetchStarredRepos, "star");

    return NextResponse.json({
      success: true,
      message: `Sync complete. ${stats.created} created, ${stats.updated} updated, ${stats.tagsCreated} new tags.`,
      stats,
    });
  } catch (error: unknown) {
    if (error instanceof NextResponse) return error;
    console.error("Error syncing stars:", error);
    return NextResponse.json(
      { error: error instanceof Error ? error.message : "Failed to sync starred repositories" },
      { status: 500 }
    );
  }
}
