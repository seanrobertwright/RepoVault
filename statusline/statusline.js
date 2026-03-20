#!/usr/bin/env node
// Claude Code Statusline - Tron HUD Edition
// Dense two-line display with box-drawing frame and braille progress bar

const { execSync } = require('child_process');
const fs = require('fs');
const path = require('path');
const os = require('os');

// ── Tron Color Palette (24-bit true color) ──────────────────────────────────
const C = {
  frame:    '\x1b[38;2;0;180;180m',
  white:    '\x1b[38;2;255;255;255m',
  dimWhite: '\x1b[38;2;180;180;180m',
  cyan:     '\x1b[38;2;0;255;255m',
  green:    '\x1b[38;2;0;255;128m',
  yellow:   '\x1b[38;2;255;255;0m',
  orange:   '\x1b[38;2;255;97;0m',
  red:      '\x1b[38;2;255;0;0m',
  dotGreen: '\x1b[38;2;0;255;0m',
  dotRed:   '\x1b[38;2;255;0;0m',
  blink:    '\x1b[5m',
  bold:     '\x1b[1m',
  reset:    '\x1b[0m',
};

const SEP = `${C.frame}│${C.reset}`;
const WALL = `${C.frame}║${C.reset}`;

// ── Helpers ─────────────────────────────────────────────────────────────────

function formatTokens(n) {
  if (n == null || n === 0) return '0';
  if (n >= 1000000) return (n / 1000000).toFixed(1) + 'M';
  if (n >= 1000) return (n / 1000).toFixed(1) + 'k';
  return String(n);
}

function formatCost(usd) {
  if (usd == null) return '$0.00';
  return '$' + usd.toFixed(2);
}

function formatDuration(ms) {
  if (ms == null || ms === 0) return '0s';
  const totalSec = Math.floor(ms / 1000);
  const min = Math.floor(totalSec / 60);
  const sec = totalSec % 60;
  if (min === 0) return `${sec}s`;
  return `${min}m${sec.toString().padStart(2, '0')}s`;
}

function brailleBar(pct, width) {
  const filled = Math.round((pct / 100) * width);
  const empty = width - filled;
  return '\u28FF'.repeat(filled) + '\u2801'.repeat(empty);
}

function contextColor(usedScaled) {
  if (usedScaled < 63) return C.green;
  if (usedScaled < 81) return C.yellow;
  if (usedScaled < 95) return C.orange;
  return C.blink + C.red;
}

// ── Git Info (cached to temp file, 5s TTL) ──────────────────────────────────

function getGitInfo(cwd) {
  const cacheFile = path.join(os.tmpdir(), 'claude-statusline-git-cache.json');
  const cacheTTL = 5000;

  // Check cache
  try {
    if (fs.existsSync(cacheFile)) {
      const stat = fs.statSync(cacheFile);
      if (Date.now() - stat.mtimeMs < cacheTTL) {
        const cached = JSON.parse(fs.readFileSync(cacheFile, 'utf8'));
        if (cached.cwd === cwd) return cached.data;
      }
    }
  } catch (e) { /* cache miss */ }

  const result = { branch: '', dirty: false, staged: 0, modified: 0, remoteUrl: '' };

  try {
    const opts = { cwd, encoding: 'utf8', timeout: 3000, stdio: ['pipe', 'pipe', 'pipe'] };

    // Branch name
    try {
      result.branch = execSync('git rev-parse --abbrev-ref HEAD', opts).trim();
    } catch (e) {
      return result; // not a git repo
    }

    // Staged and modified counts
    try {
      const status = execSync('git status --porcelain', opts).trim();
      if (status) {
        const lines = status.split('\n');
        result.dirty = true;
        for (const line of lines) {
          const idx = line[0];
          const wt = line[1];
          if (idx !== ' ' && idx !== '?') result.staged++;
          if (wt === 'M' || wt === 'D') result.modified++;
        }
      }
    } catch (e) { /* ignore */ }

    // Remote URL for clickable link
    try {
      result.remoteUrl = execSync('git config --get remote.origin.url', opts).trim();
    } catch (e) { /* no remote */ }
  } catch (e) {
    // not a git repo or git not available
  }

  // Write cache
  try {
    fs.writeFileSync(cacheFile, JSON.stringify({ cwd, data: result }));
  } catch (e) { /* ignore */ }

  return result;
}

function gitRemoteToHttps(url) {
  if (!url) return '';
  // git@github.com:user/repo.git -> https://github.com/user/repo
  const sshMatch = url.match(/git@([^:]+):(.+?)(?:\.git)?$/);
  if (sshMatch) return `https://${sshMatch[1]}/${sshMatch[2]}`;
  // https://github.com/user/repo.git -> https://github.com/user/repo
  return url.replace(/\.git$/, '');
}

function oscLink(url, text) {
  if (!url) return text;
  return `\x1b]8;;${url}\x07${text}\x1b]8;;\x07`;
}

// ── Main ────────────────────────────────────────────────────────────────────

let input = '';
process.stdin.setEncoding('utf8');
process.stdin.on('data', chunk => input += chunk);
process.stdin.on('end', () => {
  try {
    const data = JSON.parse(input);

    // ── Extract fields ──
    const model = data.model?.display_name || 'Claude';
    const dir = data.workspace?.current_dir || data.cwd || process.cwd();
    const dirname = path.basename(dir);

    // Context window
    const remaining = data.context_window?.remaining_percentage;
    const ctxSize = data.context_window?.context_window_size || 200000;
    const inputTokens = data.context_window?.current_usage?.input_tokens || 0;
    const outputTokens = data.context_window?.current_usage?.output_tokens || 0;
    const cacheCreate = data.context_window?.current_usage?.cache_creation_input_tokens || 0;
    const cacheRead = data.context_window?.current_usage?.cache_read_input_tokens || 0;
    const totalInput = data.context_window?.total_input_tokens || 0;
    const totalOutput = data.context_window?.total_output_tokens || 0;

    // Cost & duration
    const cost = data.cost?.total_cost_usd;
    const duration = data.cost?.total_duration_ms;
    const linesAdded = data.cost?.total_lines_added || 0;
    const linesRemoved = data.cost?.total_lines_removed || 0;

    // Vim mode
    const vimMode = data.vim?.mode;

    // Worktree
    const worktreeName = data.worktree?.name;
    const worktreeBranch = data.worktree?.branch;

    // Agent
    const agentName = data.agent?.name;

    // Agent Teams
    const teamsEnabled = !!(process.env.CLAUDE_CODE_EXPERIMENTAL_AGENT_TEAMS === '1');

    // ── Context bar ──
    let ctxBar = '';
    let usedScaled = 0;
    if (remaining != null) {
      const rawUsed = Math.max(0, Math.min(100, 100 - Math.round(remaining)));
      usedScaled = Math.min(100, Math.round((rawUsed / 80) * 100));
      const color = contextColor(usedScaled);
      const bar = brailleBar(usedScaled, 10);

      if (usedScaled >= 95) {
        ctxBar = `${color}\u{1F480} ${bar} ${usedScaled}%${C.reset}`;
      } else {
        ctxBar = `${color}${bar} ${usedScaled}%${C.reset}`;
      }
    } else {
      ctxBar = `${C.dimWhite}waiting...${C.reset}`;
    }

    // ── Model + Vim ──
    let modelStr = `${C.white}${C.bold}${model}${C.reset}`;
    if (vimMode) {
      const vimColor = vimMode === 'NORMAL' ? C.cyan : C.orange;
      modelStr += ` ${vimColor}[${vimMode === 'NORMAL' ? 'N' : 'I'}]${C.reset}`;
    }

    // ── Teams indicator ──
    const teamsDot = teamsEnabled ? `${C.dotGreen}\u25CF${C.reset}` : `${C.dotRed}\u25CF${C.reset}`;
    let teamsStr = `${teamsDot}${C.dimWhite}Teams${C.reset}`;
    if (teamsEnabled && agentName) {
      teamsStr += `${C.frame}:${C.cyan}${agentName}${C.reset}`;
    }

    // ── Directory ──
    const dirStr = `${C.cyan}${dirname}${C.reset}`;

    // ── Cost + Duration ──
    const costStr = `${C.orange}${formatCost(cost)}${C.reset}`;
    const durStr = `${C.dimWhite}${formatDuration(duration)}${C.reset}`;

    // ── Git info ──
    const git = getGitInfo(dir);
    let gitStr = '';
    if (git.branch) {
      const repoUrl = gitRemoteToHttps(git.remoteUrl);
      const branchDisplay = oscLink(repoUrl, git.branch);
      gitStr = `${C.cyan}${branchDisplay}${C.reset}`;
      if (git.dirty) gitStr += `${C.yellow}*${C.reset}`;
      if (git.staged > 0) gitStr += ` ${C.green}+${git.staged}${C.reset}`;
      if (git.modified > 0) gitStr += ` ${C.yellow}~${git.modified}${C.reset}`;
    } else {
      gitStr = `${C.dimWhite}no git${C.reset}`;
    }

    // ── Token counts ──
    const tokensStr = [
      `${C.white}\u2191${formatTokens(totalInput)}${C.reset}`,
      `${C.white}\u2193${formatTokens(totalOutput)}${C.reset}`,
      `${C.yellow}\u26A1${formatTokens(cacheRead)}${C.reset}`,
    ].join(' ');

    // ── Lines added/removed ──
    const linesStr = `${C.green}+${linesAdded}${C.reset} ${C.orange}-${linesRemoved}${C.reset} ${C.dimWhite}lines${C.reset}`;

    // ── Worktree ──
    let worktreeStr = '';
    if (worktreeName) {
      worktreeStr = ` ${WALL} ${C.cyan}\u{1F333}${worktreeName}${C.reset}`;
      if (worktreeBranch) {
        worktreeStr = ` ${WALL} ${C.cyan}\u{1F333}${worktreeName}${C.reset}${C.frame}:${C.cyan}${worktreeBranch}${C.reset}`;
      }
    }

    // ── Assemble lines ──
    const line1 = [
      `${C.frame}\u2554${C.reset}`,
      ` ${modelStr} ${SEP} ${teamsStr} ${SEP} ${dirStr} `,
      `${WALL}`,
      ` ${ctxBar} `,
      `${WALL}`,
      ` ${costStr} ${SEP} ${durStr} `,
      `${C.frame}\u2557${C.reset}`,
    ].join('');

    const line2Parts = [
      `${C.frame}\u255A${C.reset}`,
      ` ${gitStr} ${SEP} ${tokensStr} ${SEP} ${linesStr}`,
    ];
    if (worktreeStr) {
      line2Parts.push(worktreeStr);
    }
    line2Parts.push(` ${C.frame}\u255D${C.reset}`);
    const line2 = line2Parts.join('');

    process.stdout.write(line1 + '\n' + line2);

  } catch (e) {
    // Silent fail
    process.stdout.write(`${C.frame}\u2554${C.reset} ${C.dimWhite}statusline error${C.reset} ${C.frame}\u2557${C.reset}`);
  }
});
