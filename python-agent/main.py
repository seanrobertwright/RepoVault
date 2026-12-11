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
        stdin=asyncio.subprocess.PIPE,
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


@app.post("/api/auth/credentials")
async def auth_credentials(request: Request):
    """Write credentials JSON directly to ~/.claude/.credentials.json (for Docker environments)."""
    body = await request.json()
    creds = body.get("credentials", "").strip()
    if not creds:
        return {"success": False, "error": "No credentials provided"}
    try:
        # Validate JSON
        json.loads(creds)
        creds_dir = os.path.join(os.path.expanduser("~"), ".claude")
        os.makedirs(creds_dir, exist_ok=True)
        creds_path = os.path.join(creds_dir, ".credentials.json")
        with open(creds_path, "w") as f:
            f.write(creds)
        os.chmod(creds_path, 0o600)
        return {"success": True, "message": "Credentials saved. Click 'Check Status' to verify."}
    except json.JSONDecodeError:
        return {"success": False, "error": "Invalid JSON format"}
    except Exception as e:
        return {"success": False, "error": f"Failed to write credentials: {e}"}


@app.post("/api/auth/callback")
async def auth_callback(request: Request):
    """Accept the OAuth code from the user and feed it to the waiting claude login process."""
    global _login_process
    body = await request.json()
    code = body.get("code", "").strip()
    if not code:
        return {"success": False, "error": "No code provided"}
    if _login_process is None or _login_process.stdin is None:
        return {"success": False, "error": "No login process waiting. Click 'Login' first."}
    try:
        _login_process.stdin.write((code + "\n").encode())
        await _login_process.stdin.drain()
        # Wait briefly for process to finish
        try:
            await asyncio.wait_for(_login_process.wait(), timeout=10)
        except asyncio.TimeoutError:
            pass
        _login_process = None
        return {"success": True, "message": "Authentication code submitted. Click 'Check Status' to verify."}
    except Exception as e:
        _login_process = None
        return {"success": False, "error": f"Failed to submit code: {e}"}


# --------------- Codex CLI ---------------

@app.get("/api/auth/status/codex")
async def codex_status():
    """Check if Codex CLI is authenticated."""
    auth_file = os.path.join(os.path.expanduser("~"), ".codex", "auth.json")
    try:
        with open(auth_file) as f:
            data = json.load(f)
        has_token = bool(data.get("tokens", {}).get("access_token") or data.get("OPENAI_API_KEY"))
        return {"available": True, "authenticated": has_token}
    except FileNotFoundError:
        # Check if OPENAI_API_KEY env var is set as fallback
        if os.environ.get("OPENAI_API_KEY"):
            return {"available": True, "authenticated": True}
        return {"available": False, "authenticated": False, "error": "Codex CLI not configured. Set OPENAI_API_KEY or run 'codex login'."}
    except Exception as e:
        return {"available": False, "authenticated": False, "error": str(e)}


_cli_login_processes: dict = {}


def _keep_login_alive(name: str, process):
    """Keep a login process alive until it completes or times out."""
    _cli_login_processes[name] = process

    async def _wait():
        try:
            await asyncio.wait_for(process.wait(), timeout=120)
        except asyncio.TimeoutError:
            process.kill()
        finally:
            _cli_login_processes.pop(name, None)

    asyncio.ensure_future(_wait())


@app.post("/api/auth/login/codex")
async def codex_login():
    """Start Codex CLI login using device-auth (no localhost callback needed)."""
    try:
        process = await asyncio.create_subprocess_exec(
            "codex", "login", "--device-auth",
            stdout=asyncio.subprocess.PIPE,
            stderr=asyncio.subprocess.STDOUT,
        )
        url = None
        user_code = None
        all_lines: list[str] = []
        try:
            deadline = asyncio.get_event_loop().time() + 15
            while asyncio.get_event_loop().time() < deadline:
                remaining = max(0.1, deadline - asyncio.get_event_loop().time())
                try:
                    line_bytes = await asyncio.wait_for(process.stdout.readline(), timeout=remaining)
                except asyncio.TimeoutError:
                    break
                if not line_bytes:
                    break
                line = line_bytes.decode().strip()
                # Strip ANSI escape codes
                line = re.sub(r"\x1b\[[0-9;]*m", "", line)
                all_lines.append(line)
                # Extract the verification URL
                url_match = re.search(r"https://\S+", line)
                if url_match and not url:
                    url = url_match.group(0)
                # Extract the device code (e.g., EIMS-GRX08)
                code_match = re.search(r"\b([A-Z0-9]{4,5}-[A-Z0-9]{4,6})\b", line)
                if code_match:
                    user_code = code_match.group(1)
                # Stop once we have both
                if url and user_code:
                    break
        except Exception:
            pass
        # Keep the process alive so it can poll for completion
        _keep_login_alive("codex", process)
        if url:
            message = "Visit the URL and enter the code to authenticate."
            if user_code:
                message = f"Visit the URL and enter code: {user_code}"
            return {"success": True, "url": url, "userCode": user_code, "message": message}
        all_output = "\n".join(all_lines)
        if all_output:
            return {"success": False, "error": all_output}
        return {"success": True, "message": "Codex login started. Complete in your browser, then check status."}
    except FileNotFoundError:
        return {"success": False, "error": "Codex CLI not installed. Run: npm install -g @openai/codex"}
    except Exception as e:
        return {"success": False, "error": str(e)}


# --------------- Gemini CLI ---------------

@app.get("/api/auth/status/gemini")
async def gemini_status():
    """Check if Gemini CLI is authenticated."""
    auth_file = os.path.join(os.path.expanduser("~"), ".gemini", "oauth_creds.json")
    try:
        with open(auth_file) as f:
            data = json.load(f)
        has_token = bool(data.get("access_token"))
        return {"available": True, "authenticated": has_token}
    except FileNotFoundError:
        if os.environ.get("GOOGLE_GENERATIVE_AI_API_KEY"):
            return {"available": True, "authenticated": True}
        return {"available": False, "authenticated": False, "error": "Gemini CLI not configured. Set GOOGLE_GENERATIVE_AI_API_KEY or run 'gemini login'."}
    except Exception as e:
        return {"available": False, "authenticated": False, "error": str(e)}


@app.post("/api/auth/login/gemini")
async def gemini_login():
    """Start Gemini CLI login."""
    try:
        base = _gemini_cmd()
        process = await asyncio.create_subprocess_exec(
            *base, "login",
            stdout=asyncio.subprocess.PIPE,
            stderr=asyncio.subprocess.STDOUT,
        )
        url = None
        try:
            deadline = asyncio.get_event_loop().time() + 15
            while asyncio.get_event_loop().time() < deadline:
                remaining = max(0.1, deadline - asyncio.get_event_loop().time())
                try:
                    line_bytes = await asyncio.wait_for(process.stdout.readline(), timeout=remaining)
                except asyncio.TimeoutError:
                    break
                if not line_bytes:
                    break
                line = line_bytes.decode().strip()
                match = re.search(r"https://\S+", line)
                if match:
                    url = match.group(0)
                    break
        except Exception:
            pass
        _keep_login_alive("gemini", process)
        if url:
            return {"success": True, "url": url, "message": "Visit the URL to authenticate Gemini."}
        return {"success": True, "message": "Gemini login started. Complete in your browser, then check status."}
    except FileNotFoundError:
        return {"success": False, "error": "Gemini CLI not installed. Run: npm install -g @google/gemini-cli"}
    except Exception as e:
        return {"success": False, "error": str(e)}


# --------------- GitHub CLI ---------------

@app.get("/api/auth/status/github")
async def github_status():
    """Check if GitHub CLI is authenticated."""
    # Check GH_TOKEN env var first
    if os.environ.get("GH_TOKEN") or os.environ.get("GITHUB_TOKEN"):
        return {"available": True, "authenticated": True}
    try:
        process = await asyncio.create_subprocess_exec(
            "gh", "auth", "status",
            stdout=asyncio.subprocess.PIPE,
            stderr=asyncio.subprocess.PIPE,
        )
        stdout, stderr = await asyncio.wait_for(process.communicate(), timeout=10)
        output = (stdout.decode() + stderr.decode()).strip()
        if "Logged in" in output:
            return {"available": True, "authenticated": True}
        return {"available": True, "authenticated": False, "error": "Not logged in. Set GH_TOKEN or run 'gh auth login'."}
    except FileNotFoundError:
        return {"available": False, "authenticated": False, "error": "GitHub CLI (gh) not installed. Set GH_TOKEN in environment."}
    except asyncio.TimeoutError:
        return {"available": False, "authenticated": False, "error": "GitHub CLI timed out."}
    except Exception as e:
        return {"available": False, "authenticated": False, "error": str(e)}


@app.post("/api/auth/login/github")
async def github_login():
    """Start GitHub CLI login."""
    try:
        process = await asyncio.create_subprocess_exec(
            "gh", "auth", "login", "--web",
            stdout=asyncio.subprocess.PIPE,
            stderr=asyncio.subprocess.STDOUT,
        )
        url = None
        try:
            deadline = asyncio.get_event_loop().time() + 15
            while asyncio.get_event_loop().time() < deadline:
                remaining = max(0.1, deadline - asyncio.get_event_loop().time())
                try:
                    line_bytes = await asyncio.wait_for(process.stdout.readline(), timeout=remaining)
                except asyncio.TimeoutError:
                    break
                if not line_bytes:
                    break
                line = line_bytes.decode().strip()
                match = re.search(r"https://\S+", line)
                if match:
                    url = match.group(0)
                    break
        except Exception:
            pass
        _keep_login_alive("github", process)
        if url:
            return {"success": True, "url": url, "message": "Visit the URL to authenticate GitHub CLI."}
        return {"success": True, "message": "GitHub login started. Complete in your browser, then check status."}
    except FileNotFoundError:
        return {"success": False, "error": "GitHub CLI (gh) not installed."}
    except Exception as e:
        return {"success": False, "error": str(e)}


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
