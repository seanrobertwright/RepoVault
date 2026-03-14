import os
import subprocess
from fastapi import FastAPI, HTTPException
from pydantic import BaseModel
from typing import List, Dict, Any
import json
from models import RecommendationList

app = FastAPI()

class RepoContext(BaseModel):
    userInterests: List[Dict[str, Any]]
    trendingRepos: List[Dict[str, Any]]

import asyncio

@app.post("/api/recommendations")
async def generate_recommendations(context: RepoContext):
    # We explicitly supply the Pydantic schema to the AI to enforce structure
    schema_json = json.dumps(RecommendationList.model_json_schema(), indent=2)

    prompt = f"""I have a list of my current GitHub repositories and their tags/descriptions. Based on my interests, I want you to recommend 3-5 repositories from a list of currently trending repositories.
Please return ONLY a JSON response that conforms to the following JSON Schema. Do not include markdown formatting or extra text.

SCHEMA:
{schema_json}

My current repositories:
{json.dumps(context.userInterests, indent=2)}

Trending repositories to choose from:
{json.dumps(context.trendingRepos, indent=2)}
"""

    is_win = os.name == 'nt'
    bin_cmd = "claude"
    args = ["--model", "claude-haiku-4-5-20251001", "-p", "--print"]

    if is_win:
        # Bypass cmd.exe limits by using node directly
        appdata = os.environ.get("APPDATA", "")
        cli_js = os.path.join(appdata, "npm", "node_modules", "@anthropic-ai", "claude-code", "cli.js")
        bin_cmd = "node"
        args = [cli_js] + args

    # Pipe prompt via stdin to avoid OS argument length limits
    process = await asyncio.create_subprocess_exec(
        bin_cmd, *args,
        stdin=subprocess.PIPE,
        stdout=subprocess.PIPE,
        stderr=subprocess.PIPE
    )

    stdout, stderr = await process.communicate(input=prompt.encode())

    if process.returncode != 0:
        error_msg = stderr.decode().strip() or stdout.decode().strip()
        print(f"Claude CLI failed (exit {process.returncode}): {error_msg}")
        raise HTTPException(status_code=502, detail=f"Claude CLI error: {error_msg}")

    output_raw = stdout.decode().strip()
    # Strip markdown syntax if Claude disobeyed
    if output_raw.startswith("```json"):
        output_raw = output_raw.replace("```json", "", 1)
        if output_raw.endswith("```"):
            output_raw = output_raw[:-3]
    elif output_raw.startswith("```"):
        output_raw = output_raw.replace("```", "", 1)
        if output_raw.endswith("```"):
            output_raw = output_raw[:-3]

    output_final = output_raw.strip()

    try:
        # Enforce validation
        result = RecommendationList.model_validate_json(output_final)
    except Exception as e:
        raise HTTPException(status_code=502, detail=f"Invalid AI response: {e}")

    return result

