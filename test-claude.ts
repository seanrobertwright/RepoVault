import { spawn } from "child_process";
import fs from "fs";
import path from "path";
import os from "os";

async function run() {
  const tmpFile = path.join(os.tmpdir(), "tmp-test-data.json");
  fs.writeFileSync(tmpFile, JSON.stringify({ items: ["banana", "apple", "grape"] }));

  const prompt = `Please read the file at \${tmpFile}. Return a JSON array of the items uppercase. Return ONLY JSON, no markdown.`;
  
  const claudeProcess = spawn(
    process.platform === "win32" ? "claude.cmd" : "claude",
    [
      "--model", "claude-3-5-haiku-20241022",
      "-p", prompt,
      "--print"
    ],
    { shell: process.platform === "win32" }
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
      fs.unlinkSync(tmpFile);
      resolve(true);
    });
    claudeProcess.on("error", reject);
  });
}

run().catch(console.error);
