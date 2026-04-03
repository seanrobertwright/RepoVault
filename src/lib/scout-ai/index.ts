// Barrel re-export — preserves existing imports from "@/lib/scout-ai"
export type { RepoSuggestion, ScoutResponse, UserContext } from "./types";
export { calculateRelevanceScore } from "./scoring";
export { generateScoutResponse, getAIScoutRecommendations } from "./generate";
export { buildUserContext } from "./context";
export { SCOUT_TOOLS, createToolExecutor } from "./agent";
export { buildScoutSystemPrompt } from "./system-prompt";
