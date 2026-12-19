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
    ClassifyRequest,
    ClassifyResponse,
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
    # Determinism note (CLASS-04 / Success Criterion 5):
    # The Claude CLI does not expose a --temperature flag (verified via `claude --help` 2026-04-21 —
    # see 17-01-SUMMARY.md "Research Open Question #1: RESOLVED / Branch B"). Determinism is therefore
    # enforced at three other layers:
    #   1. Pinned model: claude-haiku-4-5-20251001 (same constant in classify_commits and _call_claude default).
    #   2. Cache-by-SHA + classifyingVersion: src/lib/graph/classifier.ts only re-queries rows where
    #      classification IS NULL OR classifyingVersion < CLASSIFYING_VERSION; identical commits never
    #      re-hit the LLM, so output stability is guaranteed at the application layer.
    #   3. Prompt-level determinism preamble in _build_classifier_prompt (see below).
    # Do NOT remove this comment or the preamble without bumping CLASSIFYING_VERSION.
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


# ---------------------------------------------------------------------------
# Phase 17: commit classifier
# ---------------------------------------------------------------------------

def _build_classifier_prompt(commits, include_explanation: bool) -> str:
    type_list = "feat, fix, refactor, perf, docs, test, build, ci, chore, security, revert"
    domain_list = "auth, db, ui, api, infra"
    explain_clause = (
        "Also include a one-sentence `explanation` (max 20 words) per commit."
        if include_explanation else
        "Do NOT include explanations — set `explanation` to null."
    )
    commits_json = [
        {
            "sha": c.sha,
            "message": c.message,
            "files": [f.model_dump() for f in c.diffSummary.files],
            "truncatedFiles": c.diffSummary.truncatedFiles.model_dump() if c.diffSummary.truncatedFiles else None,
        }
        for c in commits
    ]
    return (
        "IMPORTANT: respond deterministically; do not vary output between runs for identical inputs. "
        "Given the same commits and includeExplanation flag, produce byte-identical JSON.\n\n"
        "You classify git commits. For each input commit, output ONE object with:\n"
        f"- `type`: exactly one of [{type_list}]\n"
        f"- `domains`: zero or more of [{domain_list}]\n"
        f"- `explanation`: {'a one-line string' if include_explanation else 'null'}\n"
        "Rules:\n"
        "- Use message + changed file paths + additions/deletions to decide.\n"
        "- If ONLY `*.test.*` or `__tests__/` files are touched → type=test.\n"
        "- If ONLY `.md` files under any path → type=docs.\n"
        "- Security-relevant (auth, CVE, sanitize, escape, token leak) → type=security.\n"
        "- Prefer `fix` over `feat` when the message starts with 'fix', 'bug', 'patch'.\n"
        "Return ONLY valid JSON in this exact shape:\n"
        '{"results": [{"sha": "<sha>", "type": "<type>", "domains": [], "explanation": null}]}\n\n'
        f"{explain_clause}\n\n"
        "Commits:\n"
        f"{json.dumps(commits_json, indent=2)}"
    )


@app.post("/api/classify-commits")
async def classify_commits(request: ClassifyRequest) -> ClassifyResponse:
    model = "claude-haiku-4-5-20251001"
    prompt = _build_classifier_prompt(request.commits, request.includeExplanation)
    with langfuse.start_as_current_observation(
        as_type="span",
        name="python-agent-classify-commits",
        input={"batchSize": len(request.commits), "includeExplanation": request.includeExplanation},
    ) as root_span:
        root_span.update(metadata={"model": model})
        last_error: Optional[Exception] = None
        for attempt in range(2):
            with langfuse.start_as_current_observation(
                as_type="generation",
                name="claude-cli-classification",
                model=model,
                input=prompt,
            ) as gen:
                try:
                    raw = await _call_claude(prompt, model)
                    result = ClassifyResponse.model_validate_json(_extract_json(raw))
                    # COST-05: reconcile SHAs — the returned set must exactly
                    # match the requested set. Reject partial (missing SHAs) or
                    # fabricated (extra/unknown SHAs) batches with 422 instead of
                    # persisting classifications keyed to commits we never asked
                    # about. Runs AFTER a successful parse (post-retry).
                    requested = {c.sha for c in request.commits}
                    returned = {r.sha for r in result.results}
                    if returned != requested:
                        missing = sorted(requested - returned)
                        extra = sorted(returned - requested)
                        gen.update(metadata={
                            "attempt": attempt + 1,
                            "error_type": "sha_mismatch",
                            "missing": len(missing),
                            "extra": len(extra),
                        })
                        root_span.update(output={
                            "error": "sha_mismatch", "missing": len(missing), "extra": len(extra),
                        })
                        langfuse.flush()
                        raise HTTPException(
                            status_code=422,
                            detail=(
                                f"Classifier SHA mismatch: {len(missing)} requested SHA(s) missing, "
                                f"{len(extra)} unexpected SHA(s) returned"
                            ),
                        )
                    gen.update(output=result.model_dump(), metadata={"attempt": attempt + 1})
                    root_span.update(output=result.model_dump())
                    langfuse.flush()
                    return result
                except RuntimeError as e:
                    gen.update(metadata={"attempt": attempt + 1, "error_type": "cli_error", "error": str(e)})
                    root_span.update(output={"error": str(e)})
                    langfuse.flush()
                    raise HTTPException(status_code=502, detail=f"Claude CLI error: {e}")
                except HTTPException:
                    # Explicit HTTP errors (e.g. the 422 SHA-mismatch above) are a
                    # deliberate rejection — do NOT swallow them into the generic
                    # parse-retry path below.
                    raise
                except Exception as e:
                    last_error = e
                    gen.update(metadata={"attempt": attempt + 1, "error_type": "parse_error", "error": str(e)})
                    if attempt == 0:
                        continue
        root_span.update(output={"error": str(last_error)})
        langfuse.flush()
        raise HTTPException(status_code=502, detail=f"Invalid classifier response: {last_error}")
