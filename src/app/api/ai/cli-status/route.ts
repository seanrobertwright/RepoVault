import { NextRequest, NextResponse } from "next/server";
import { auth, type SessionWithToken } from "@/lib/auth";
import { execFile } from "child_process";
import { promisify } from "util";
import { readFile } from "fs/promises";
import { homedir } from "os";
import { join } from "path";

const execFileAsync = promisify(execFile);

async function checkClaude(): Promise<{ available: boolean; authenticated: boolean; error?: string }> {
  try {
    const res = await fetch(`${process.env.PYTHON_AGENT_URL}/api/auth/status`);
    const data = await res.json();
    return { available: true, authenticated: !!data.authenticated };
  } catch {
    return { available: false, authenticated: false, error: "Claude Code CLI not found" };
  }
}

async function checkCodex(): Promise<{ available: boolean; authenticated: boolean; error?: string }> {
  try {
    const authFile = join(homedir(), ".codex", "auth.json");
    const content = await readFile(authFile, "utf-8");
    const data = JSON.parse(content);
    const hasToken = !!(data.tokens?.access_token || data.OPENAI_API_KEY);
    return { available: true, authenticated: hasToken };
  } catch {
    return { available: false, authenticated: false, error: "Codex CLI not configured" };
  }
}

async function checkGemini(): Promise<{ available: boolean; authenticated: boolean; error?: string }> {
  try {
    const authFile = join(homedir(), ".gemini", "oauth_creds.json");
    const content = await readFile(authFile, "utf-8");
    const data = JSON.parse(content);
    return { available: true, authenticated: !!data.access_token };
  } catch {
    return { available: false, authenticated: false, error: "Gemini CLI not configured" };
  }
}

async function checkGitHub(): Promise<{ available: boolean; authenticated: boolean; error?: string }> {
  try {
    const { stdout } = await execFileAsync("gh", ["auth", "status"], {
      timeout: 5000,
      encoding: "utf-8",
    });
    const isLoggedIn = stdout.includes("Logged in");
    return { available: true, authenticated: isLoggedIn };
  } catch (error) {
    // gh auth status outputs to stderr on some versions
    const errMsg = error instanceof Error ? (error as { stderr?: string }).stderr || error.message : "";
    if (typeof errMsg === "string" && errMsg.includes("Logged in")) {
      return { available: true, authenticated: true };
    }
    if (typeof errMsg === "string" && errMsg.includes("not logged")) {
      return { available: true, authenticated: false };
    }
    return { available: false, authenticated: false, error: "GitHub CLI (gh) not found" };
  }
}

export async function GET() {
  const session = (await auth()) as SessionWithToken | null;
  if (!session) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const [claude, codex, gemini, github] = await Promise.all([
    checkClaude(),
    checkCodex(),
    checkGemini(),
    checkGitHub(),
  ]);

  return NextResponse.json({ claude, codex, gemini, github });
}

export async function POST(request: NextRequest) {
  const session = (await auth()) as SessionWithToken | null;
  if (!session) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const { cli } = await request.json();

  const loginCommands: Record<string, { cmd: string; args: string[] }> = {
    claude: { cmd: "claude", args: ["login"] },
    codex: { cmd: "codex", args: ["login"] },
    gemini: { cmd: "gemini", args: ["login"] },
    github: { cmd: "gh", args: ["auth", "login", "--web"] },
  };

  // Proxy Claude login to the Python agent where the CLI lives
  if (cli === "claude") {
    try {
      const res = await fetch(`${process.env.PYTHON_AGENT_URL}/api/auth/login`, { method: "POST" });
      const data = await res.json();
      return NextResponse.json(data);
    } catch {
      return NextResponse.json(
        { success: false, error: "Could not reach AI agent service." },
        { status: 503 }
      );
    }
  }

  const config = loginCommands[cli];
  if (!config) {
    return NextResponse.json({ error: "Unknown CLI" }, { status: 400 });
  }

  try {
    // CLI login commands are interactive — they open a browser
    // We spawn them detached so the user can complete auth in the browser
    const { spawn } = require("child_process");
    const child = spawn(config.cmd, config.args, {
      detached: true,
      stdio: "ignore",
      shell: true,
    });
    child.unref();

    return NextResponse.json({
      success: true,
      message: `${cli} login started. Complete authentication in your browser, then click "Check Status".`,
    });
  } catch (error) {
    return NextResponse.json(
      { error: `Failed to start ${cli} login: ${error instanceof Error ? error.message : "unknown error"}` },
      { status: 500 }
    );
  }
}
