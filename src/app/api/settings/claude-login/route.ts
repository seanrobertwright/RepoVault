import { NextRequest, NextResponse } from "next/server";
import { auth } from "@/lib/auth";

export async function GET(_request: NextRequest) {
  try {
    const session = await auth();
    if (!session?.user?.id) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    // Check auth status via the Python agent
    const res = await fetch(`${process.env.PYTHON_AGENT_URL}/api/auth/status`, {
      headers: { "X-Agent-Token": process.env.PYTHON_AGENT_TOKEN ?? "" },
    });
    const data = await res.json();
    return NextResponse.json(data);
  } catch (_error: unknown) {
    return NextResponse.json(
      { authenticated: false, error: "Could not reach AI agent service." },
      { status: 503 }
    );
  }
}

export async function POST(_request: NextRequest) {
  try {
    const session = await auth();
    if (!session?.user?.id) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    // Proxy login request to the Python agent where Claude CLI lives
    const res = await fetch(`${process.env.PYTHON_AGENT_URL}/api/auth/login`, {
      method: "POST",
      headers: { "X-Agent-Token": process.env.PYTHON_AGENT_TOKEN ?? "" },
    });
    const data = await res.json();
    return NextResponse.json(data);
  } catch (error: unknown) {
    console.error("Error initiating Claude login:", error);
    return NextResponse.json(
      { success: false, error: "Could not reach AI agent service." },
      { status: 503 }
    );
  }
}

export async function PATCH(request: NextRequest) {
  try {
    const session = await auth();
    if (!session?.user?.id) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    const body = await request.json();

    // Option 1: Full credentials JSON — write directly to agent container
    if (body.credentials) {
      try {
        // Validate it's proper JSON
        const parsed = JSON.parse(body.credentials);
        if (!parsed || typeof parsed !== "object") {
          return NextResponse.json({ error: "Invalid credentials JSON" }, { status: 400 });
        }

        // Forward credentials to the Python agent to write to disk
        const res = await fetch(`${process.env.PYTHON_AGENT_URL}/api/auth/credentials`, {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            "X-Agent-Token": process.env.PYTHON_AGENT_TOKEN ?? "",
          },
          body: JSON.stringify({ credentials: body.credentials }),
        });
        const data = await res.json();
        return NextResponse.json(data);
      } catch {
        return NextResponse.json({ error: "Invalid JSON format" }, { status: 400 });
      }
    }

    // Option 2: OAuth code — forward to the waiting login process
    const { code } = body;
    if (!code) {
      return NextResponse.json({ error: "No code or credentials provided" }, { status: 400 });
    }

    const res = await fetch(`${process.env.PYTHON_AGENT_URL}/api/auth/callback`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "X-Agent-Token": process.env.PYTHON_AGENT_TOKEN ?? "",
      },
      body: JSON.stringify({ code }),
    });
    const data = await res.json();
    return NextResponse.json(data);
  } catch (error: unknown) {
    console.error("Error submitting auth:", error);
    return NextResponse.json(
      { success: false, error: "Could not reach AI agent service." },
      { status: 503 }
    );
  }
}
