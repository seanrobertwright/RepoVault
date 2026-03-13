import { spawn } from "child_process";
import fs from "fs";
import path from "path";

async function run() {
  const cliPath = path.join(
    process.env.APPDATA || "",
    "npm",
    "node_modules",
    "@anthropic-ai",
    "claude-code",
    "cli.js"
  );
  
  if (!fs.existsSync(cliPath)) {
    console.error("cli.js not found at:", cliPath);
    return;
  }

  // Generate a long prompt > 9000 chars
  const prompt = "Can you reply with just the word 'BANANA'? " + "a".repeat(9000);
  
  console.log("Starting node with cli.js...");
  const claudeProcess = spawn(
    "node",
    [
      cliPath,
      "--model", "claude-3-5-haiku-20241022",
      "-p", prompt,
      "--print"
    ],
    { shell: false } // Crucial: skip cmd.exe
  );

  let stdout = "";
  let stderr = "";

  claudeProcess.stdout.on("data", (data) => stdout += data.toString());
  claudeProcess.stderr.on("data", (data) => stderr += data.toString());

  await new Promise((resolve, reject) => {
    claudeProcess.on("close", (code) => {
      console.log("Exit code:", code);
      console.log("STDOUT:", stdout);
      console.log("STDERR:", stderr);
      resolve(true);
    });
    claudeProcess.on("error", reject);
  });
}

run().catch(console.error);
