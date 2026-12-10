import { NextRequest, NextResponse } from "next/server";
import { auth, type SessionWithToken } from "@/lib/auth";

const AGENT_URL = process.env.PYTHON_AGENT_URL || "http://localhost:8008";

async function proxyStatus(endpoint: string): Promise<{ available: boolean; authenticated: boolean; error?: string }> {
  try {
    const res = await fetch(`${AGENT_URL}${endpoint}`, {
      headers: { "X-Agent-Token": process.env.PYTHON_AGENT_TOKEN ?? "" },
      signal: AbortSignal.timeout(10000),
    });
    return await res.json();
  } catch {
    return { available: false, authenticated: false, error: "Could not reach AI agent service." };
  }
}

export async function GET() {
  const session = (await auth()) as SessionWithToken | null;
  if (!session?.user?.id) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const [claude, codex, gemini, github] = await Promise.all([
    proxyStatus("/api/auth/status"),
    proxyStatus("/api/auth/status/codex"),
    proxyStatus("/api/auth/status/gemini"),
    proxyStatus("/api/auth/status/github"),
  ]);

  return NextResponse.json({ claude, codex, gemini, github });
}

export async function POST(request: NextRequest) {
  const session = (await auth()) as SessionWithToken | null;
  if (!session?.user?.id) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const { cli } = await request.json();

  const loginEndpoints: Record<string, string> = {
    claude: "/api/auth/login",
    codex: "/api/auth/login/codex",
    gemini: "/api/auth/login/gemini",
    github: "/api/auth/login/github",
  };

  const endpoint = loginEndpoints[cli];
  if (!endpoint) {
    return NextResponse.json({ error: "Unknown CLI" }, { status: 400 });
  }

  try {
    const res = await fetch(`${AGENT_URL}${endpoint}`, {
      method: "POST",
      headers: { "X-Agent-Token": process.env.PYTHON_AGENT_TOKEN ?? "" },
      signal: AbortSignal.timeout(20000),
    });
    const data = await res.json();
    return NextResponse.json(data);
  } catch {
    return NextResponse.json(
      { success: false, error: "Could not reach AI agent service." },
      { status: 503 }
    );
  }
}
