import os
import re
import secrets
import shutil
import subprocess
from fastapi import Depends, FastAPI, HTTPException, Request, Security
from fastapi.security import APIKeyHeader
from pydantic import BaseModel
from typing import List, Dict, Any, Optional
import json
from models import (
    RecommendationList,
    RecommendationResponse,
)
from langfuse import get_client, observe
from dotenv import load_dotenv

# Load .env from parent directory (project root)
load_dotenv(os.path.join(os.path.dirname(__file__), "..", ".env"))

_agent_token = os.environ.get("PYTHON_AGENT_TOKEN", "")
_api_key_header = APIKeyHeader(name="X-Agent-Token", auto_error=False)


def require_agent_token(provided: str = Security(_api_key_header)) -> None:
    if not _agent_token:
        raise HTTPException(status_code=503, detail="Agent token not configured")
    if not provided or not secrets.compare_digest(provided, _agent_token):
        raise HTTPException(status_code=401, detail="Invalid or missing X-Agent-Token")


app = FastAPI(dependencies=[Depends(require_agent_token)])

# Send prompts and replies to Langfuse only when both of its keys are set. The client
# would count an empty key as set.
if not (os.environ.get("LANGFUSE_PUBLIC_KEY") and os.environ.get("LANGFUSE_SECRET_KEY")):
    os.environ["LANGFUSE_TRACING_ENABLED"] = "false"

# Initialize Langfuse client (reads LANGFUSE_* env vars automatically)
langfuse = get_client()


class RepoContext(BaseModel):
    userInterests: List[Dict[str, Any]]
    trendingRepos: List[Dict[str, Any]]
    recommendedLimit: int = 5


import asyncio


def _claude_cmd():
    """Return the base command to invoke the Claude CLI, handling Windows."""
    found = shutil.which("claude")
    if found:
        return [found]
    if os.name == 'nt':
        appdata = os.environ.get("APPDATA", "")
        cli_js = os.path.join(appdata, "npm", "node_modules", "@anthropic-ai", "claude-code", "cli.js")
        if os.path.isfile(cli_js):
            return ["node", cli_js]
    return ["claude"]


def _gemini_cmd():
    """Return the base command to invoke the Gemini CLI, handling Windows."""
    found = shutil.which("gemini")
    if found:
        return [found]
    if os.name == 'nt':
        appdata = os.environ.get("APPDATA", "")
        cli_js = os.path.join(appdata, "npm", "node_modules", "@google", "gemini-cli", "bundle", "gemini.js")
        if os.path.isfile(cli_js):
            return ["node", cli_js]
    return ["gemini"]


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


# The agent has no sign-in endpoints: RepoVault shows the command that signs each AI
# command-line tool in, and the user runs it (#72).


# --------------- Gemini Chat Proxy ---------------


@app.post("/api/gemini/chat")
async def gemini_chat(request: Request):
    """Proxy Gemini chat requests via `gemini -p` CLI (uses Code Assist API with OAuth)."""
    body = await request.json()
    messages = body.get("messages", [])
    model = body.get("model", "gemini-2.0-flash")

    # Build a single prompt from the messages
    parts = []
    for msg in messages:
        if msg["role"] == "system":
            parts.append(f"System: {msg['content']}")
        elif msg["role"] == "assistant":
            parts.append(f"Assistant: {msg['content']}")
        else:
            parts.append(msg["content"])
    prompt = "\n\n".join(parts)

    try:
        base = _gemini_cmd()
        args = [*base, "-p", prompt, "-m", model, "--sandbox", "false"]
        process = await asyncio.create_subprocess_exec(
            *args,
            stdin=asyncio.subprocess.PIPE,
            stdout=asyncio.subprocess.PIPE,
            stderr=asyncio.subprocess.PIPE,
        )
        stdout, stderr = await asyncio.wait_for(process.communicate(), timeout=120)

        # gemini -p writes response to stderr (mixed with warnings); stdout may be empty
        # The actual response is the last meaningful output
        stdout_text = stdout.decode().strip()
        stderr_text = stderr.decode().strip()

        if process.returncode != 0 and not stdout_text:
            raise HTTPException(status_code=502, detail=f"Gemini CLI failed: {stderr_text or 'Unknown error'}")

        content = stdout_text
        return {
            "content": content,
            "usage": {"inputTokens": 0, "outputTokens": 0},
            "model": model,
        }
    except asyncio.TimeoutError:
        raise HTTPException(status_code=504, detail="Gemini CLI timed out")
    except HTTPException:
        raise
    except FileNotFoundError:
        raise HTTPException(status_code=502, detail="Gemini CLI not installed")
    except Exception as e:
        raise HTTPException(status_code=502, detail=str(e))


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

