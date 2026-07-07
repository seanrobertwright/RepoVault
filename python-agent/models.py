from pydantic import BaseModel, Field, conlist
from typing import List, Literal, Optional

# COST-05: input caps for the classifier boundary. The TS side chunks commits
# at 20 per request (batch.ts:17 chunkCommits(_, 20)); these caps reject any
# over-large / over-long batch with a 422 before the LLM is ever invoked.
MAX_COMMITS_PER_BATCH = 20
MAX_MESSAGE_LEN = 10_000
MAX_EXPLANATION_LEN = 2_000
MAX_FILES_PER_DIFF = 300
MAX_FILENAME_LEN = 500

class Recommendation(BaseModel):
    fullName: str = Field(description="The full repository name, e.g., 'owner/repo'")
    reason: str = Field(description="A personalized 2-sentence explanation of why the user would like this based on their existing repos.")

class RecommendationList(BaseModel):
    recommendations: List[Recommendation]

class RecommendationResponse(BaseModel):
    recommendations: List[Recommendation]
    model: Optional[str] = None


# ---------------------------------------------------------------------------
# Phase 17: commit classifier contracts
# ---------------------------------------------------------------------------

CommitType = Literal["feat","fix","refactor","perf","docs","test",
                     "build","ci","chore","security","revert"]
Domain = Literal["auth","db","ui","api","infra"]

class DiffFile(BaseModel):
    filename: str = Field(..., max_length=MAX_FILENAME_LEN)
    additions: int
    deletions: int
    status: str  # added|modified|removed|renamed

class TruncatedFiles(BaseModel):
    count: int
    linesOmitted: int

class DiffSummary(BaseModel):
    files: conlist(DiffFile, max_length=MAX_FILES_PER_DIFF)
    truncatedFiles: Optional[TruncatedFiles] = None

class CommitInput(BaseModel):
    sha: str = Field(..., max_length=64)
    message: str = Field(..., max_length=MAX_MESSAGE_LEN)
    diffSummary: DiffSummary

class ClassifyRequest(BaseModel):
    commits: conlist(CommitInput, max_length=MAX_COMMITS_PER_BATCH)
    includeExplanation: bool = False

class ClassifyResult(BaseModel):
    sha: str
    type: CommitType
    domains: List[Domain] = Field(default_factory=list)
    explanation: Optional[str] = Field(default=None, max_length=MAX_EXPLANATION_LEN)

class ClassifyResponse(BaseModel):
    results: List[ClassifyResult]
