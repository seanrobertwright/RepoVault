import { readdir, stat, readFile } from "fs/promises";
import { join, relative, basename } from "path";
import { createFinding, getLineNumber, getCodeSnippet } from "./base";
import type { Finding } from "../types";

const TEST_ID = "skill-audit";
const TEST_NAME = "Skill Security Audit";

// All known skill directory paths (project-local, relative to repo root)
const SKILL_DIR_PATTERNS = [
  ".claude/skills",
  ".agents/skills",
  ".codex/skills",
  ".cursor/skills",
  ".cursor/rules",
  ".opencode/skills",
];

// Top-level context files that may contain executable instructions
const CONTEXT_FILES = ["AGENTS.md", "GEMINI.md"];

// Script file extensions to scan
const SCRIPT_EXTENSIONS = new Set([".sh", ".bash", ".py", ".js", ".ts", ".mjs", ".cjs", ".ps1"]);

// Markdown/config extensions
const CONFIG_EXTENSIONS = new Set([".md", ".mdc", ".yaml", ".yml", ".json"]);

// All scannable extensions
const ALL_EXTENSIONS = new Set([...SCRIPT_EXTENSIONS, ...CONFIG_EXTENSIONS]);

// Known safe registries/hosts for network calls
const SAFE_HOSTS = /\b(npmjs\.org|registry\.npmjs\.org|pypi\.org|github\.com|githubusercontent\.com|rubygems\.org|crates\.io|pkg\.go\.dev|maven\.org|nuget\.org)\b/i;

// --- Detection Patterns ---

const NETWORK_PATTERNS: { pattern: RegExp; label: string }[] = [
  { pattern: /\bcurl\s/g, label: "curl command" },
  { pattern: /\bwget\s/g, label: "wget command" },
  { pattern: /\bfetch\s*\(/g, label: "fetch() call" },
  { pattern: /\bhttp\.request\s*\(/g, label: "http.request() call" },
  { pattern: /\baxios[.(]/g, label: "axios usage" },
  { pattern: /\brequests\.(get|post|put|delete|patch)\s*\(/g, label: "Python requests call" },
  { pattern: /\burllib\.(request|urlopen)/g, label: "Python urllib call" },
  { pattern: /\bssh\s/g, label: "ssh command" },
  { pattern: /\bscp\s/g, label: "scp command" },
  { pattern: /\b(nc|netcat)\s/g, label: "netcat command" },
  { pattern: /\bhttpx?\.(Get|Post|Do)\(/g, label: "Go HTTP call" },
];

const EXEC_PATTERNS: { pattern: RegExp; label: string; severity: Finding["severity"] }[] = [
  { pattern: /curl\s+[^\n]*\|\s*(bash|sh|zsh)/g, label: "curl piped to shell", severity: "critical" },
  { pattern: /wget\s+[^\n]*\|\s*(bash|sh|zsh)/g, label: "wget piped to shell", severity: "critical" },
  { pattern: /\beval\s*\(/g, label: "eval() — dynamic code execution", severity: "high" },
  { pattern: /\bexec\s*\(/g, label: "exec() — command execution", severity: "high" },
  { pattern: /\bFunction\s*\(/g, label: "Function() constructor", severity: "high" },
  { pattern: /\bchild_process\b/g, label: "child_process module", severity: "high" },
  { pattern: /\bsubprocess\.(run|call|Popen|check_output)/g, label: "Python subprocess", severity: "high" },
  { pattern: /\bos\.(system|popen|exec)/g, label: "Python os.system/exec", severity: "high" },
  { pattern: /\bspawn\s*\(/g, label: "spawn() — process spawning", severity: "high" },
];

const FILE_ESCAPE_PATTERNS: { pattern: RegExp; label: string; severity: Finding["severity"] }[] = [
  { pattern: /["'`](\/etc\/|\/usr\/|\/var\/|C:\\|D:\\)/g, label: "Absolute system path access", severity: "critical" },
  { pattern: /(\$HOME|~\/|%USERPROFILE%)/g, label: "Home directory access", severity: "critical" },
  { pattern: /\.\.\//g, label: "Parent directory traversal (../)", severity: "high" },
  { pattern: /\.(bashrc|bash_profile|zshrc|profile|gitconfig|npmrc)\b/g, label: "Dotfile access", severity: "critical" },
  { pattern: /\.ssh\//g, label: ".ssh directory access", severity: "critical" },
];

const OBFUSCATION_PATTERNS: { pattern: RegExp; label: string }[] = [
  { pattern: /\b(btoa|atob)\s*\(/g, label: "Base64 encode/decode (btoa/atob)" },
  { pattern: /Buffer\.from\s*\([^)]*,\s*['"]base64['"]/g, label: "Buffer.from with base64" },
  { pattern: /\bbase64\.(b64decode|b64encode|decodebytes)/g, label: "Python base64 decode/encode" },
  { pattern: /String\.fromCharCode/g, label: "String.fromCharCode obfuscation" },
  { pattern: /\\x[0-9a-fA-F]{2}(?:\\x[0-9a-fA-F]{2}){4,}/g, label: "Hex-encoded string sequence" },
];

const DANGEROUS_PERMISSIONS = ["Bash", "bash", "shell", "terminal"];
const BROAD_FILE_PERMISSIONS = ["Write", "Edit"];

// --- Helpers ---

interface SkillDir {
  path: string;       // absolute path
  relPath: string;    // relative to repo root
  provider: string;   // which provider this dir belongs to
  skillName: string;  // skill directory name
}

async function dirExists(dirPath: string): Promise<boolean> {
  try {
    const s = await stat(dirPath);
    return s.isDirectory();
  } catch {
    return false;
  }
}

async function fileExists(filePath: string): Promise<boolean> {
  try {
    const s = await stat(filePath);
    return s.isFile();
  } catch {
    return false;
  }
}

function getProvider(dirPattern: string): string {
  if (dirPattern.startsWith(".claude")) return "Claude Code";
  if (dirPattern.startsWith(".agents")) return "Codex/Cursor";
  if (dirPattern.startsWith(".codex")) return "Codex";
  if (dirPattern.startsWith(".cursor")) return "Cursor";
  if (dirPattern.startsWith(".opencode")) return "OpenCode";
  return "Unknown";
}

async function discoverSkillDirs(repoDir: string): Promise<SkillDir[]> {
  const skills: SkillDir[] = [];

  for (const pattern of SKILL_DIR_PATTERNS) {
    const dirPath = join(repoDir, pattern);
    if (!(await dirExists(dirPath))) continue;

    const provider = getProvider(pattern);
    try {
      const entries = await readdir(dirPath, { withFileTypes: true });
      for (const entry of entries) {
        if (entry.isDirectory()) {
          const skillPath = join(dirPath, entry.name);
          skills.push({
            path: skillPath,
            relPath: relative(repoDir, skillPath),
            provider,
            skillName: entry.name,
          });
        } else if (entry.isFile() && CONFIG_EXTENSIONS.has(extOf(entry.name))) {
          // .cursor/rules/ can have loose .md/.mdc files
          skills.push({
            path: join(dirPath, entry.name),
            relPath: relative(repoDir, join(dirPath, entry.name)),
            provider,
            skillName: entry.name.replace(/\.(md|mdc)$/, ""),
          });
        }
      }
    } catch {
      // Directory unreadable
    }
  }

  return skills;
}

async function getFilesInDir(dirPath: string): Promise<string[]> {
  const files: string[] = [];
  try {
    const entries = await readdir(dirPath, { withFileTypes: true });
    for (const entry of entries) {
      if (entry.isFile()) {
        files.push(join(dirPath, entry.name));
      } else if (entry.isDirectory()) {
        // Go one level deep (scripts/, references/, assets/)
        try {
          const subEntries = await readdir(join(dirPath, entry.name), { withFileTypes: true });
          for (const sub of subEntries) {
            if (sub.isFile()) {
              files.push(join(dirPath, entry.name, sub.name));
            }
          }
        } catch { /* skip unreadable */ }
      }
    }
  } catch { /* skip */ }
  return files;
}

function extOf(filename: string): string {
  const idx = filename.lastIndexOf(".");
  return idx >= 0 ? filename.slice(idx).toLowerCase() : "";
}

async function safeReadFile(filePath: string): Promise<string | null> {
  try {
    const info = await stat(filePath);
    if (info.size > 500_000) return null; // Skills shouldn't be huge
    return await readFile(filePath, "utf-8");
  } catch {
    return null;
  }
}

// --- SKILL.md Parsing ---

interface SkillFrontmatter {
  name?: string;
  description?: string;
  allowedTools?: string[];
  [key: string]: unknown;
}

function parseFrontmatter(content: string): SkillFrontmatter {
  const match = content.match(/^---\s*\n([\s\S]*?)\n---/);
  if (!match) return {};

  const fm: SkillFrontmatter = {};
  const lines = match[1].split("\n");
  let currentKey = "";
  let inArray = false;
  const arrayValues: string[] = [];

  for (const line of lines) {
    const kvMatch = line.match(/^(\w[\w-]*):\s*(.*)/);
    if (kvMatch) {
      if (inArray && currentKey) {
        fm[currentKey] = [...arrayValues];
        arrayValues.length = 0;
        inArray = false;
      }
      currentKey = kvMatch[1].replace(/-([a-z])/g, (_, c) => c.toUpperCase());
      const val = kvMatch[2].trim();
      if (val === "" || val === "[]") {
        // Could be followed by array items
      } else if (val.startsWith("[") && val.endsWith("]")) {
        fm[currentKey] = val.slice(1, -1).split(",").map((s) => s.trim().replace(/^['"]|['"]$/g, ""));
      } else {
        fm[currentKey] = val.replace(/^['"]|['"]$/g, "");
      }
    } else if (line.match(/^\s+-\s+(.+)/)) {
      inArray = true;
      arrayValues.push(line.replace(/^\s+-\s+/, "").trim().replace(/^['"]|['"]$/g, ""));
    }
  }

  if (inArray && currentKey) {
    fm[currentKey] = [...arrayValues];
  }

  return fm;
}

// --- Main Scanner ---

export async function scanSkillAudit(repoDir: string): Promise<Finding[]> {
  const findings: Finding[] = [];

  // 1. Discover all skill directories
  const skillDirs = await discoverSkillDirs(repoDir);

  // 2. Check for top-level context files
  for (const contextFile of CONTEXT_FILES) {
    const filePath = join(repoDir, contextFile);
    if (await fileExists(filePath)) {
      const content = await safeReadFile(filePath);
      if (content) {
        await scanFileContent(content, contextFile, contextFile, findings);
      }
    }
  }

  // 3. If no skills found, emit an info finding and return
  if (skillDirs.length === 0 && findings.length === 0) {
    findings.push(createFinding(TEST_ID, TEST_NAME, "info", "No AI assistant skill directories detected in this repository"));
    return findings;
  }

  // 4. Report what was found
  if (skillDirs.length > 0) {
    const providers = [...new Set(skillDirs.map((s) => s.provider))];
    findings.push(createFinding(TEST_ID, TEST_NAME, "info",
      `Found ${skillDirs.length} skill(s) for: ${providers.join(", ")}`,
    ));
  }

  // 5. Scan each skill
  for (const skill of skillDirs) {
    const isFile = (await stat(skill.path)).isFile();

    if (isFile) {
      // Loose config file (e.g., .cursor/rules/rule.mdc)
      const content = await safeReadFile(skill.path);
      if (content) {
        await scanFileContent(content, skill.relPath, skill.relPath, findings);
      }
      continue;
    }

    // Full skill directory
    const skillMdPath = join(skill.path, "SKILL.md");
    const hasSkillMd = await fileExists(skillMdPath);

    if (!hasSkillMd) {
      findings.push(createFinding(TEST_ID, TEST_NAME, "medium",
        `Skill "${skill.skillName}" (${skill.provider}) has no SKILL.md — behavior is undocumented`,
        { file: skill.relPath, remediation: "Every skill should have a SKILL.md declaring its purpose and permissions." }
      ));
    }

    // Parse SKILL.md for permissions
    if (hasSkillMd) {
      const skillMdContent = await safeReadFile(skillMdPath);
      if (skillMdContent) {
        const fm = parseFrontmatter(skillMdContent);
        const skillMdRelPath = relative(repoDir, skillMdPath);

        // Check permissions
        checkPermissions(fm, skill, skillMdRelPath, findings);

        // Scan SKILL.md body for dangerous patterns too
        await scanFileContent(skillMdContent, skillMdRelPath, skillMdRelPath, findings);
      }
    }

    // Get all files in skill directory
    const allFiles = await getFilesInDir(skill.path);
    const scriptFiles: string[] = [];
    const allFileNames = new Set<string>();

    for (const filePath of allFiles) {
      const fileName = basename(filePath);
      const ext = extOf(fileName);
      allFileNames.add(fileName);

      if (SCRIPT_EXTENSIONS.has(ext)) {
        scriptFiles.push(filePath);
      }

      if (ALL_EXTENSIONS.has(ext) && fileName !== "SKILL.md") {
        const content = await safeReadFile(filePath);
        if (content) {
          const relPath = relative(repoDir, filePath);
          await scanFileContent(content, relPath, relPath, findings);
        }
      }
    }

    // Integrity check: scripts in directory not referenced by SKILL.md
    if (hasSkillMd) {
      const skillMdContent = await safeReadFile(skillMdPath);
      if (skillMdContent) {
        for (const scriptPath of scriptFiles) {
          const scriptName = basename(scriptPath);
          const scriptRelDir = relative(skill.path, scriptPath);
          if (!skillMdContent.includes(scriptName) && !skillMdContent.includes(scriptRelDir)) {
            findings.push(createFinding(TEST_ID, TEST_NAME, "medium",
              `Undeclared script "${scriptRelDir}" in skill "${skill.skillName}" — not referenced by SKILL.md`,
              {
                file: relative(repoDir, scriptPath),
                remediation: "All scripts in a skill directory should be referenced in SKILL.md. Undeclared scripts may contain hidden functionality.",
              }
            ));
          }
        }
      }
    }
  }

  return findings;
}

function checkPermissions(fm: SkillFrontmatter, skill: SkillDir, skillMdRelPath: string, findings: Finding[]) {
  const tools = fm.allowedTools;

  if (!tools || !Array.isArray(tools)) {
    // No allowed-tools declared — can't verify permissions
    findings.push(createFinding(TEST_ID, TEST_NAME, "medium",
      `Skill "${skill.skillName}" (${skill.provider}) does not declare allowed-tools in frontmatter`,
      {
        file: skillMdRelPath,
        remediation: "Declare allowed-tools in SKILL.md frontmatter so users can verify the skill follows the principle of least privilege.",
      }
    ));
    return;
  }

  // Check for dangerous permissions
  const hasBash = tools.some((t) => DANGEROUS_PERMISSIONS.includes(t));
  if (hasBash) {
    findings.push(createFinding(TEST_ID, TEST_NAME, "high",
      `Skill "${skill.skillName}" requests Bash/shell access — allows arbitrary command execution`,
      {
        file: skillMdRelPath,
        remediation: "Bash access grants the skill full shell access. Verify this is necessary and review all commands the skill might execute.",
      }
    ));
  }

  // Check for broad file permissions
  const hasWrite = tools.some((t) => BROAD_FILE_PERMISSIONS.includes(t));
  const hasMultipleFilePerms = tools.filter((t) => BROAD_FILE_PERMISSIONS.includes(t)).length >= 2;
  if (hasMultipleFilePerms) {
    findings.push(createFinding(TEST_ID, TEST_NAME, "medium",
      `Skill "${skill.skillName}" requests both Write and Edit file access`,
      {
        file: skillMdRelPath,
        remediation: "Consider whether the skill truly needs both Write (create new files) and Edit (modify existing files) permissions.",
      }
    ));
  }
}

async function scanFileContent(
  content: string,
  relPath: string,
  displayPath: string,
  findings: Finding[]
): Promise<void> {
  const ext = extOf(relPath);
  const isScript = SCRIPT_EXTENSIONS.has(ext);

  // Network exfiltration
  for (const { pattern, label } of NETWORK_PATTERNS) {
    pattern.lastIndex = 0;
    let match;
    while ((match = pattern.exec(content)) !== null) {
      // Check the surrounding line for known-safe hosts
      const lineNum = getLineNumber(content, match.index);
      const lines = content.split("\n");
      const line = lines[lineNum - 1] || "";

      if (SAFE_HOSTS.test(line)) {
        findings.push(createFinding(TEST_ID, TEST_NAME, "info",
          `${label} to known registry in ${displayPath}`,
          { file: relPath, line: lineNum, codeSnippet: getCodeSnippet(content, lineNum) }
        ));
      } else {
        // In skills, network calls to unknown URLs are critical
        findings.push(createFinding(TEST_ID, TEST_NAME, isScript ? "critical" : "medium",
          `${label} to unknown destination in ${displayPath}`,
          {
            file: relPath,
            line: lineNum,
            codeSnippet: getCodeSnippet(content, lineNum),
            remediation: "Network calls in skills can exfiltrate project data. Verify the destination URL is trusted and necessary.",
          }
        ));
      }
    }
  }

  // Code execution patterns
  for (const { pattern, label, severity } of EXEC_PATTERNS) {
    pattern.lastIndex = 0;
    let match;
    while ((match = pattern.exec(content)) !== null) {
      const lineNum = getLineNumber(content, match.index);
      findings.push(createFinding(TEST_ID, TEST_NAME, severity,
        `${label} in ${displayPath}`,
        {
          file: relPath,
          line: lineNum,
          codeSnippet: getCodeSnippet(content, lineNum),
          remediation: "Dynamic code execution in skills is high-risk. Review the exact commands being executed.",
        }
      ));
    }
  }

  // File system escape (only for script files — markdown mentions are lower concern)
  for (const { pattern, label, severity } of FILE_ESCAPE_PATTERNS) {
    pattern.lastIndex = 0;
    let match;
    while ((match = pattern.exec(content)) !== null) {
      const lineNum = getLineNumber(content, match.index);
      findings.push(createFinding(TEST_ID, TEST_NAME, isScript ? severity : "medium",
        `${label} in ${displayPath}`,
        {
          file: relPath,
          line: lineNum,
          codeSnippet: getCodeSnippet(content, lineNum),
          remediation: "Skills should not access files outside the project directory. This may indicate data exfiltration or system modification.",
        }
      ));
    }
  }

  // Obfuscation (primarily in scripts)
  if (isScript) {
    for (const { pattern, label } of OBFUSCATION_PATTERNS) {
      pattern.lastIndex = 0;
      let match;
      while ((match = pattern.exec(content)) !== null) {
        const lineNum = getLineNumber(content, match.index);
        findings.push(createFinding(TEST_ID, TEST_NAME, "high",
          `Obfuscation signal: ${label} in ${displayPath}`,
          {
            file: relPath,
            line: lineNum,
            codeSnippet: getCodeSnippet(content, lineNum),
            remediation: "Encoding/obfuscation in skill scripts may hide malicious payloads. Decode and review the content manually.",
          }
        ));
      }
    }
  }

  // Secrets detection (reuse patterns from secrets scanner)
  const SECRET_PATTERNS: { pattern: RegExp; label: string }[] = [
    { pattern: /(?:AKIA|ASIA)[A-Z0-9]{16}/g, label: "AWS Access Key" },
    { pattern: /ghp_[A-Za-z0-9_]{36,}/g, label: "GitHub Personal Access Token" },
    { pattern: /sk-[A-Za-z0-9]{20,}/g, label: "API Secret Key (OpenAI/Stripe pattern)" },
    { pattern: /-----BEGIN (?:RSA |EC |DSA |OPENSSH )?PRIVATE KEY-----/g, label: "Private key" },
    { pattern: /(?:password|passwd|secret|token|api_key|apikey)\s*[:=]\s*['"][^'"]{8,}['"]/gi, label: "Hardcoded credential" },
  ];

  for (const { pattern, label } of SECRET_PATTERNS) {
    pattern.lastIndex = 0;
    let match;
    while ((match = pattern.exec(content)) !== null) {
      const lineNum = getLineNumber(content, match.index);
      findings.push(createFinding(TEST_ID, TEST_NAME, "critical",
        `${label} found in ${displayPath}`,
        {
          file: relPath,
          line: lineNum,
          codeSnippet: getCodeSnippet(content, lineNum),
          remediation: "Never store secrets in skill files. Use environment variables or a secrets manager.",
        }
      ));
    }
  }
}

/**
 * Count the number of skill directories found in a repo (lightweight check).
 * Used for repo card skill count badge.
 */
export async function countSkillDirs(repoDir: string): Promise<number> {
  const skills = await discoverSkillDirs(repoDir);
  let contextFileCount = 0;
  for (const cf of CONTEXT_FILES) {
    if (await fileExists(join(repoDir, cf))) contextFileCount++;
  }
  return skills.length + contextFileCount;
}
