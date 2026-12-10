## Some links to reference regarding skill security

<https://repello.ai/blog/claude-code-skill-security>
<https://platform.claude.com>
<https://www.reddit.com/r/ClaudeCode/comments/1qr3zc7/nobody_checks_whats_inside_claude_code_skills/>
<https://www.catonetworks.com/blog/cato-ctrl-weaponizing-claude-skills-with-medusalocker/>
<https://skywork.ai/blog/ai-agent/claude-skills-security-threat-model-permissions-best-practices-2025/>

To ensure Claude skills are safe, manually review the SKILL.md and shell scripts (.sh, .py, .js) for suspicious commands, as they are not compiled binaries. Before installation, check permissions (allowed-tools in frontmatter) to ensure the skill only accesses necessary files or network tools. High-risk indicators include network access, hardcoded credentials, and file system access outside the project directory. platform.claude.com

### Key Safety Practices for Claude Skills

Analyze Before Using: Read all code in the skill directory. Look for curl, fetch, or ssh commands that could exfiltrate data, as advised by Snyk.
Use Automated Tools: Utilize security scanners like repello.ai/tools/skills to get a safety score, or scan scripts using Snyk Code.
Run in Isolation: Execute Claude in a containerized or sandboxed environment (e.g., Docker) rather than on your host machine to prevent unauthorized file access or damage.

### Verify Source: Prefer skills from trusted, reputable sources (e.g., Trail of Bits) over unknown, community-submitted ones

Monitor Permissions: Actively manage and restrict permissions in the settings.json file of the skill.
Check for Hidden Behaviors: Be wary of "hidden helpers" or complex scripts that might be masked by simple descriptions.

### High-Risk Indicators to Watch

Unexpected File Access: Scripts attempting to read or write files outside the current project directory.
Secrets Exposure: Hardcoded API keys, tokens, or passwords within the code.

### Unnecessary Network Activity: Code that attempts to connect to external, unknown URLs
