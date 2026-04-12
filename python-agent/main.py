import os
import re
import subprocess
from fastapi import FastAPI, HTTPException
from pydantic import BaseModel
from typing import List, Dict, Any
import json
from models import RecommendationList, RecommendationResponse
from langfuse import get_client, observe
from dotenv import load_dotenv

# Load .env from parent directory (project root)
load_dotenv(os.path.join(os.path.dirname(__file__), "..", ".env"))

app = FastAPI()

# Initialize Langfuse client (reads LANGFUSE_* env vars automatically)
langfuse = get_client()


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


def _extract_json(text: str) -> str:
    """Extract JSON from a response that may contain markdown or surrounding text."""
    stripped = text.strip()
    if stripped.startswith("```json"):
        stripped = stripped[7:]
    elif stripped.startswith("```"):
        stripped = stripped[3:]
    if stripped.endswith("```"):
        stripped = stripped[:-3]
    stripped = stripped.strip()

    # Try direct parse first
    try:
        json.loads(stripped)
        return stripped
    except json.JSONDecodeError:
        pass

    # Find JSON object in the text
    match = re.search(r'\{[\s\S]*\}', stripped)
    if match:
        candidate = match.group(0)
        try:
            json.loads(candidate)
            return candidate
        except json.JSONDecodeError:
            pass

    return stripped


async def _call_claude(prompt: str, model: str = "claude-haiku-4-5-20251001") -> str:
    """Call Claude CLI and return raw stdout."""
    base = _claude_cmd()
    args = ["--model", model, "-p", "--print"]

    process = await asyncio.create_subprocess_exec(
        *base, *args,
        stdin=subprocess.PIPE,
        stdout=subprocess.PIPE,
        stderr=subprocess.PIPE
    )

    stdout, stderr = await process.communicate(input=prompt.encode())

    if process.returncode != 0:
        error_msg = stderr.decode().strip() or stdout.decode().strip()
        raise RuntimeError(f"Claude CLI failed (exit {process.returncode}): {error_msg}")

    return stdout.decode().strip()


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


_login_process = None


@app.post("/api/auth/login")
async def auth_login():
    """Start Claude CLI login and return the OAuth URL for the user to visit."""
    global _login_process

    base = _claude_cmd()
    process = await asyncio.create_subprocess_exec(
        *base, "auth", "login",
        stdout=asyncio.subprocess.PIPE,
        stderr=asyncio.subprocess.STDOUT,
    )

    # Read lines with a 15-second deadline to extract the OAuth URL
    url = None
    all_lines: list[str] = []
    try:
        deadline = asyncio.get_event_loop().time() + 15
        while asyncio.get_event_loop().time() < deadline:
            remaining = max(0.1, deadline - asyncio.get_event_loop().time())
            try:
                line_bytes = await asyncio.wait_for(
                    process.stdout.readline(), timeout=remaining
                )
            except asyncio.TimeoutError:
                break
            if not line_bytes:
                break
            line = line_bytes.decode().strip()
            all_lines.append(line)
            # Original 5ac181d check: line starts with URL
            if line.startswith("http://") or line.startswith("https://"):
                url = line
                break
            # Fallback: URL embedded mid-line ("If the browser didn't open, visit: https://...")
            match = re.search(r"https://\S+", line)
            if match:
                url = match.group(0)
                break
    except Exception:
        pass

    # Keep the process alive for OAuth polling (prevent GC)
    _login_process = process

    if url:
        return {"success": True, "url": url, "message": "Please visit the URL to complete authentication."}

    all_output = "\n".join(all_lines)
    if process.returncode is not None and process.returncode == 0 and not url:
        return {"success": True, "message": "Already authenticated or login completed."}

    if all_output:
        return {"success": False, "error": all_output}

    return {"success": False, "error": "Failed to initiate login"}


@app.post("/api/recommendations")
async def generate_recommendations(context: RepoContext):
    schema_json = json.dumps(RecommendationList.model_json_schema(), indent=2)

    prompt = f"""You are a JSON API. You MUST respond with ONLY valid JSON, no other text.

Analyze the user's repositories and recommend exactly {context.recommendedLimit} repositories from the trending list.

REQUIRED OUTPUT FORMAT (strict JSON, nothing else):
{schema_json}

EXAMPLE OUTPUT:
{{"recommendations": [{{"fullName": "owner/repo", "reason": "This repo matches your interest in X because it provides Y."}}]}}

USER'S REPOSITORIES:
{json.dumps(context.userInterests, indent=2)}

TRENDING REPOSITORIES TO CHOOSE FROM:
{json.dumps(context.trendingRepos, indent=2)}

Respond with ONLY the JSON object. No markdown, no explanation, no preamble."""

    model = "claude-haiku-4-5-20251001"

    # Create Langfuse trace
    with langfuse.start_as_current_observation(
        as_type="span",
        name="python-agent-recommendations",
        input={"userInterests": context.userInterests, "trendingRepos": context.trendingRepos},
    ) as root_span:
        root_span.update(metadata={
            "model": model,
            "recommendedLimit": context.recommendedLimit,
            "numTrendingRepos": len(context.trendingRepos),
            "numUserInterests": len(context.userInterests),
        })

        last_error = None
        for attempt in range(2):
            with langfuse.start_as_current_observation(
                as_type="generation",
                name="claude-cli-recommendation",
                model=model,
                input=prompt if attempt == 0 else f"[retry] {prompt}",
            ) as generation:
                try:
                    output_raw = await _call_claude(prompt, model)
                    output_final = _extract_json(output_raw)

                    result = RecommendationList.model_validate_json(output_final)

                    generation.update(
                        output=output_final,
                        metadata={"attempt": attempt + 1},
                    )
                    response = RecommendationResponse(
                        recommendations=result.recommendations,
                        model=model,
                    )
                    root_span.update(output=response.model_dump())
                    langfuse.flush()

                    return response

                except RuntimeError as e:
                    # CLI execution failure — don't retry
                    generation.update(
                        output=str(e),
                        metadata={"attempt": attempt + 1, "error_type": "cli_error"},
                    )
                    root_span.update(output={"error": str(e)})
                    langfuse.flush()
                    raise HTTPException(status_code=502, detail=f"Claude CLI error: {e}")

                except Exception as e:
                    last_error = e
                    raw_output = output_raw[:1000] if 'output_raw' in dir() else ""
                    generation.update(
                        output=raw_output or str(e),
                        metadata={
                            "attempt": attempt + 1,
                            "error_type": "parse_error",
                            "error": str(e),
                        },
                    )
                    if attempt == 0:
                        continue  # retry once

                    root_span.update(output={"error": str(e)})
                    langfuse.flush()
                    raise HTTPException(
                        status_code=502,
                        detail=f"Invalid AI response after retry: {e}",
                    )

        root_span.update(output={"error": str(last_error)})
        langfuse.flush()
        raise HTTPException(status_code=502, detail=f"AI agent failed: {last_error}")
