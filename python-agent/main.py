import os
import subprocess
from fastapi import FastAPI, HTTPException
from fastapi.responses import StreamingResponse
from pydantic import BaseModel
from typing import List, Dict, Any
import json
from models import RecommendationList

app = FastAPI()

class RepoContext(BaseModel):
    userInterests: List[Dict[str, Any]]
    trendingRepos: List[Dict[str, Any]]
    recommendedLimit: int = 5

import asyncio


def _claude_cmd():
    """Return the base command to invoke the Claude CLI, handling Windows."""
    if os.name == 'nt':
        appdata = os.environ.get("APPDATA", "")
        cli_js = os.path.join(appdata, "npm", "node_modules", "@anthropic-ai", "claude-code", "cli.js")
        return ["node", cli_js]
    return ["claude"]


@app.get("/api/auth/status")
async def auth_status():
    """Check if Claude CLI is authenticated."""
    base = _claude_cmd()
    process = await asyncio.create_subprocess_exec(
        *base, "--version",
        stdout=subprocess.PIPE,
        stderr=subprocess.PIPE
    )
    stdout, stderr = await process.communicate()

    # Try a minimal prompt to see if auth works
    test = await asyncio.create_subprocess_exec(
        *base, "-p", "--print", "--model", "claude-haiku-4-5-20251001",
        stdin=subprocess.PIPE,
        stdout=subprocess.PIPE,
        stderr=subprocess.PIPE
    )
    test_out, test_err = await test.communicate(input=b"Say OK")

    if test.returncode == 0:
        return {"authenticated": True, "version": stdout.decode().strip()}
    else:
        error = test_err.decode().strip() or test_out.decode().strip()
        return {"authenticated": False, "error": error, "version": stdout.decode().strip()}


@app.post("/api/auth/login")
async def auth_login():
    """Start Claude CLI login and return the URL for the user to visit."""
    base = _claude_cmd()
    process = await asyncio.create_subprocess_exec(
        *base, "auth", "login", "--no-open",
        stdout=subprocess.PIPE,
        stderr=subprocess.PIPE
    )
    stdout, stderr = await process.communicate()
    output = stdout.decode().strip()
    err_output = stderr.decode().strip()

    # Claude auth login --no-open prints a URL the user should visit
    # Look for a URL in the output
    all_output = output + "\n" + err_output
    url = None
    for line in all_output.split("\n"):
        line = line.strip()
        if line.startswith("http://") or line.startswith("https://"):
            url = line
            break

    if process.returncode == 0 and not url:
        # Already authenticated or login succeeded without URL
        return {"success": True, "message": "Already authenticated or login completed."}

    if url:
        return {"success": True, "url": url, "message": "Please visit the URL to complete authentication."}

    return {"success": False, "error": all_output or "Failed to initiate login"}


@app.post("/api/recommendations")
async def generate_recommendations(context: RepoContext):
    # We explicitly supply the Pydantic schema to the AI to enforce structure
    schema_json = json.dumps(RecommendationList.model_json_schema(), indent=2)

    prompt = f"""I have a list of my current GitHub repositories and their tags/descriptions. Based on my interests, I want you to recommend exactly {context.recommendedLimit} repositories from a list of currently trending repositories.
Please return ONLY a JSON response that conforms to the following JSON Schema. Do not include markdown formatting or extra text.

SCHEMA:
{schema_json}

My current repositories:
{json.dumps(context.userInterests, indent=2)}

Trending repositories to choose from:
{json.dumps(context.trendingRepos, indent=2)}
"""

    base = _claude_cmd()
    args = ["--model", "claude-haiku-4-5-20251001", "-p", "--print"]

    # Pipe prompt via stdin to avoid OS argument length limits
    process = await asyncio.create_subprocess_exec(
        *base, *args,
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
