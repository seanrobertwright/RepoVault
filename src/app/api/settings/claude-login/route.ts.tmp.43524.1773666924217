import { NextRequest, NextResponse } from "next/server";
import { auth } from "@/lib/auth";

export async function GET(request: NextRequest) {
  try {
    const session = await auth();
    if (!session?.user?.id) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    // Check auth status via the Python agent
    const res = await fetch("http://localhost:8010/api/auth/status");
    const data = await res.json();
    return NextResponse.json(data);
  } catch (error: any) {
    return NextResponse.json(
      { authenticated: false, error: "Could not reach AI agent service." },
      { status: 503 }
    );
  }
}

export async function POST(request: NextRequest) {
  try {
    const session = await auth();
    if (!session?.user?.id) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    // Proxy login request to the Python agent where Claude CLI lives
    const res = await fetch("http://localhost:8010/api/auth/login", {
      method: "POST",
    });
    const data = await res.json();
    return NextResponse.json(data);
  } catch (error: any) {
    console.error("Error initiating Claude login:", error);
    return NextResponse.json(
      { success: false, error: "Could not reach AI agent service." },
      { status: 503 }
    );
  }
}
