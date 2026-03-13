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

from fastapi.responses import StreamingResponse
import asyncio

@app.post("/api/recommendations")
async def generate_recommendations(context: RepoContext):
    async def stream_logic():
        try:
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
            args = ["--model", "claude-3-5-haiku-20241022", "-p", prompt, "--print"]

            if is_win:
                # Bypass cmd.exe limits by using node directly
                appdata = os.environ.get("APPDATA", "")
                cli_js = os.path.join(appdata, "npm", "node_modules", "@anthropic-ai", "claude-code", "cli.js")
                bin_cmd = "node"
                args = [cli_js] + args

            # Execute claude in a separate thread to not block the event loop
            process = await asyncio.create_subprocess_exec(
                bin_cmd, *args,
                stdout=subprocess.PIPE,
                stderr=subprocess.PIPE
            )

            stdout, stderr = await process.communicate()

            if process.returncode != 0:
                error_msg = stderr.decode().strip()
                yield json.dumps({"error": f"Claude CLI error: {error_msg}"})
                return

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

            # Enforce validation
            RecommendationList.model_validate_json(output_final)
            yield output_final

        except Exception as e:
            yield json.dumps({"error": str(e)})

    return StreamingResponse(stream_logic(), media_type="application/json")

