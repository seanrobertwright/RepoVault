import { NextRequest, NextResponse } from "next/server";
import { auth } from "@/lib/auth";
import { spawn } from "child_process";

export async function POST(request: NextRequest) {
  try {
    const session = await auth();
    if (!session?.user?.id) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    // Fire and forget - Claude Code auth login opens a browser window
    const claudeProcess = spawn(
      process.platform === "win32" ? "claude.cmd" : "claude",
      ["auth", "login"],
      { 
        shell: process.platform === "win32",
        detached: true,
        stdio: 'ignore'
      }
    );

    claudeProcess.unref();

    return NextResponse.json({ message: "Claude login initiated in a new window." });

  } catch (error: any) {
    console.error("Error initiating Claude login:", error);
    return NextResponse.json(
      { error: "Internal Server Error", details: error.message },
      { status: 500 }
    );
  }
}
