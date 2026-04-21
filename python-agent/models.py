from pydantic import BaseModel, Field
from typing import List, Literal, Optional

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
    filename: str
    additions: int
    deletions: int
    status: str  # added|modified|removed|renamed

class TruncatedFiles(BaseModel):
    count: int
    linesOmitted: int

class DiffSummary(BaseModel):
    files: List[DiffFile]
    truncatedFiles: Optional[TruncatedFiles] = None

class CommitInput(BaseModel):
    sha: str
    message: str
    diffSummary: DiffSummary

class ClassifyRequest(BaseModel):
    commits: List[CommitInput]
    includeExplanation: bool = False

class ClassifyResult(BaseModel):
    sha: str
    type: CommitType
    domains: List[Domain] = Field(default_factory=list)
    explanation: Optional[str] = None

class ClassifyResponse(BaseModel):
    results: List[ClassifyResult]
