from pydantic import BaseModel, Field
from typing import List, Optional

class Recommendation(BaseModel):
    fullName: str = Field(description="The full repository name, e.g., 'owner/repo'")
    reason: str = Field(description="A personalized 2-sentence explanation of why the user would like this based on their existing repos.")

class RecommendationList(BaseModel):
    recommendations: List[Recommendation]

class RecommendationResponse(BaseModel):
    recommendations: List[Recommendation]
    model: Optional[str] = None
