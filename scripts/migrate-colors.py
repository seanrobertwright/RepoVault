#!/usr/bin/env python3
"""
Bulk color migration script: hardcoded hex -> CSS variable tokens.
Processes all .tsx/.ts files, replacing Tailwind arbitrary hex values
with CSS variable token classes.

EXCLUSIONS: shiki.ts, language-colors.ts, code-view.tsx (Shiki theme colors)
"""

import re
import os
import sys

# Files to EXCLUDE from migration
EXCLUDE_PATTERNS = [
    'src/lib/shiki.ts',
    'src/lib/language-colors.ts',
    'src/components/viewer/code-view.tsx',  # Shiki code-view colors
    'node_modules',
]

def should_exclude(filepath):
    for pattern in EXCLUDE_PATTERNS:
        if pattern in filepath.replace('\\', '/'):
            return True
    return False

# ============================================================
# Tailwind class-level replacements (in className strings)
# ============================================================

# Background colors
CLASS_REPLACEMENTS = [
    # Backgrounds
    (r'bg-\[#0a0a14\]', 'bg-background'),
    (r'bg-\[#12121f\]', 'bg-secondary'),
    (r'bg-\[#16162a\]', 'bg-card'),
    (r'bg-\[#1a1a2e\]', 'bg-card'),
    (r'bg-\[#2a2a3e\]', 'bg-muted'),
    (r'bg-\[#2a2a3a\]', 'bg-muted'),

    # Text colors
    (r'text-\[#e0e0ff\]', 'text-foreground'),
    (r'text-\[#8888aa\]', 'text-muted-foreground'),
    (r'text-\[#00f0ff\]', 'text-primary'),
    (r'text-\[#ff2d95\]', 'text-destructive'),
    (r'text-\[#b44dff\]', 'text-ring'),
    (r'text-\[#ff8c00\]', 'text-chart-1'),
    (r'text-\[#39ff14\]', 'text-chart-5'),
    (r'text-\[#555570\]', 'text-muted-foreground/60'),

    # Border colors
    (r'border-\[#00f0ff\]', 'border-primary'),
    (r'border-\[#ff2d95\]', 'border-destructive'),
    (r'border-\[#b44dff\]', 'border-ring'),
    (r'border-\[#ff8c00\]', 'border-chart-1'),
    (r'border-\[#2a2a3e\]', 'border-border'),
    (r'border-\[#2a2a3a\]', 'border-border'),
    (r'border-\[#16162a\]', 'border-card'),
    (r'border-\[#12121f\]', 'border-secondary'),
    (r'border-\[#39ff14\]', 'border-chart-5'),

    # Ring colors
    (r'ring-\[#00f0ff\]', 'ring-primary'),
    (r'ring-\[#ff2d95\]', 'ring-destructive'),
    (r'ring-\[#b44dff\]', 'ring-ring'),

    # From/To/Via (gradients)
    (r'from-\[#0a0a14\]', 'from-background'),
    (r'from-\[#12121f\]', 'from-secondary'),
    (r'from-\[#16162a\]', 'from-card'),
    (r'from-\[#00f0ff\]', 'from-primary'),
    (r'from-\[#ff2d95\]', 'from-destructive'),
    (r'from-\[#b44dff\]', 'from-ring'),
    (r'to-\[#0a0a14\]', 'to-background'),
    (r'to-\[#12121f\]', 'to-secondary'),
    (r'to-\[#16162a\]', 'to-card'),
    (r'to-\[#00f0ff\]', 'to-primary'),
    (r'to-\[#ff2d95\]', 'to-destructive'),
    (r'via-\[#00f0ff\]', 'via-primary'),
    (r'via-\[#ff2d95\]', 'via-destructive'),
    (r'via-\[#b44dff\]', 'via-ring'),

    # Placeholder colors
    (r'placeholder-\[#8888aa\]', 'placeholder-muted-foreground'),
    (r'placeholder-\[#555570\]', 'placeholder-muted-foreground/60'),

    # Fill/Stroke
    (r'fill-\[#00f0ff\]', 'fill-primary'),
    (r'fill-\[#ff2d95\]', 'fill-destructive'),
    (r'fill-\[#b44dff\]', 'fill-ring'),
    (r'stroke-\[#00f0ff\]', 'stroke-primary'),
    (r'stroke-\[#ff2d95\]', 'stroke-destructive'),

    # Divide
    (r'divide-\[#16162a\]', 'divide-card'),
    (r'divide-\[#2a2a3e\]', 'divide-border'),
    (r'divide-\[#2a2a3a\]', 'divide-border'),

    # Outline
    (r'outline-\[#00f0ff\]', 'outline-primary'),
    (r'outline-\[#ff2d95\]', 'outline-destructive'),

    # Decoration
    (r'decoration-\[#00f0ff\]', 'decoration-primary'),
    (r'decoration-\[#ff2d95\]', 'decoration-destructive'),
]

# Shadow replacements (Tailwind arbitrary shadow values)
SHADOW_REPLACEMENTS = [
    # Common glow patterns -> CSS variable glow
    (r'shadow-\[0_0_20px_rgba\(0,240,255,0\.2\)\]', 'shadow-[var(--glow-muted)]'),
    (r'shadow-\[0_0_20px_rgba\(0,240,255,0\.3\)\]', 'shadow-[var(--glow)]'),
    (r'shadow-\[0_0_20px_rgba\(255,45,149,0\.2\)\]', 'shadow-[var(--glow-muted)]'),
    (r'shadow-\[0_0_20px_rgba\(255,45,149,0\.3\)\]', 'shadow-[var(--glow)]'),
    (r'shadow-\[0_0_20px_rgba\(255,45,149,0\.4\)\]', 'shadow-[var(--glow)]'),
    (r'shadow-\[0_0_20px_rgba\(180,77,255,0\.2\)\]', 'shadow-[var(--glow-muted)]'),
    (r'shadow-\[0_0_30px_rgba\(180,77,255,0\.2\)\]', 'shadow-[var(--glow)]'),
    (r'shadow-\[0_0_30px_rgba\(0,0,0,0\.5\)\]', 'shadow-[0_0_30px_rgba(0,0,0,0.5)]'),  # keep black shadows
    (r'shadow-\[0_0_40px_rgba\(0,0,0,0\.4\)\]', 'shadow-[0_0_40px_rgba(0,0,0,0.4)]'),  # keep black shadows
    (r'shadow-\[0_0_15px_rgba\(0,240,255,0\.15\),0_0_30px_rgba\(0,240,255,0\.05\)\]', 'shadow-[var(--glow-muted)]'),
    (r'shadow-\[0_0_30px_rgba\(255,140,0,0\.05\)\]', 'shadow-[var(--glow-muted)]'),
    (r'shadow-\[0_0_20px_rgba\(0,0,0,0\.5\)\]', 'shadow-[0_0_20px_rgba(0,0,0,0.5)]'),  # keep black
    (r'shadow-\[0_0_6px_rgba\(57,255,20,0\.5\)\]', 'shadow-[var(--glow-muted)]'),
]

# Inline style replacements for textShadow/boxShadow
INLINE_STYLE_REPLACEMENTS = [
    # textShadow with cyan
    (r'style=\{\{ textShadow: "0 0 20px rgba\(0, 240, 255, 0\.3\)" \}\}', 'style={{ textShadow: "var(--glow-muted)" }}'),
    (r'style=\{\{ textShadow: "0 0 20px rgba\(0, 240, 255, 0\.2\)" \}\}', 'style={{ textShadow: "var(--glow-muted)" }}'),
    (r'style=\{\{ textShadow: "0 0 15px rgba\(0, 240, 255, 0\.3\)" \}\}', 'style={{ textShadow: "var(--glow-muted)" }}'),
    (r'style=\{\{ textShadow: "0 0 12px rgba\(0, 240, 255, 0\.2\)" \}\}', 'style={{ textShadow: "var(--glow-muted)" }}'),
    (r'style=\{\{ textShadow: "0 0 10px rgba\(0, 240, 255, 0\.3\)" \}\}', 'style={{ textShadow: "var(--glow-muted)" }}'),
    (r'style=\{\{ textShadow: "0 0 10px rgba\(0, 240, 255, 0\.2\)" \}\}', 'style={{ textShadow: "var(--glow-muted)" }}'),
    (r'style=\{\{ textShadow: "0 0 10px rgba\(0, 240, 255, 0\.15\)" \}\}', 'style={{ textShadow: "var(--glow-muted)" }}'),
    # textShadow with purple
    (r'style=\{\{ textShadow: "0 0 20px rgba\(180, 77, 255, 0\.3\)" \}\}', 'style={{ textShadow: "var(--glow-muted)" }}'),
    (r'style=\{\{ textShadow: "0 0 10px rgba\(180, 77, 255, 0\.3\)" \}\}', 'style={{ textShadow: "var(--glow-muted)" }}'),
    # textShadow with orange
    (r'style=\{\{ textShadow: "0 0 20px rgba\(255, 140, 0, 0\.3\)" \}\}', 'style={{ textShadow: "var(--glow-muted)" }}'),
    # textShadow with pink
    (r'style=\{\{ textShadow: "0 0 12px rgba\(255, 45, 149, 0\.6\)" \}\}', 'style={{ textShadow: "var(--glow)" }}'),
    (r'style=\{\{ textShadow: "0 0 20px rgba\(255, 45, 149, 0\.3\)" \}\}', 'style={{ textShadow: "var(--glow-muted)" }}'),
    # boxShadow with pink
    (r'style=\{\{ boxShadow: "inset 0 0 20px rgba\(255, 45, 149, 0\.1\)" \}\}', 'style={{ boxShadow: "inset var(--glow-muted)" }}'),
]

# Inline style color/backgroundColor replacements
INLINE_COLOR_REPLACEMENTS = [
    # color: "#hex" -> use CSS var
    (r"""color: ['"]#00f0ff['"]""", 'color: "var(--primary)"'),
    (r"""color: ['"]#ff2d95['"]""", 'color: "var(--destructive)"'),
    (r"""color: ['"]#b44dff['"]""", 'color: "var(--ring)"'),
    (r"""color: ['"]#e0e0ff['"]""", 'color: "var(--foreground)"'),
    (r"""color: ['"]#8888aa['"]""", 'color: "var(--muted-foreground)"'),
    (r"""color: ['"]#39ff14['"]""", 'color: "var(--chart-5)"'),
    (r"""color: ['"]#ff8c00['"]""", 'color: "var(--chart-1)"'),
    (r"""color: ['"]#ff6e27['"]""", 'color: "var(--destructive)"'),
    # backgroundColor
    (r"""backgroundColor: ['"]#0a0a14['"]""", 'backgroundColor: "var(--background)"'),
    (r"""backgroundColor: ['"]#12121f['"]""", 'backgroundColor: "var(--secondary)"'),
    (r"""backgroundColor: ['"]#16162a['"]""", 'backgroundColor: "var(--card)"'),
    (r"""backgroundColor: ['"]#1a1a2e['"]""", 'backgroundColor: "var(--card)"'),
    # borderColor
    (r"""borderColor: ['"]#00f0ff['"]""", 'borderColor: "var(--primary)"'),
    (r"""borderColor: ['"]#ff2d95['"]""", 'borderColor: "var(--destructive)"'),
    (r"""borderColor: ['"]#b44dff['"]""", 'borderColor: "var(--ring)"'),
]

# JS object color values (e.g., color: "#00f0ff" in config objects)
JS_COLOR_REPLACEMENTS = [
    (r'color: "#00f0ff"', 'color: "hsl(var(--primary))"'),
    (r'color: "#ff2d95"', 'color: "hsl(var(--destructive))"'),
    (r'color: "#b44dff"', 'color: "hsl(var(--ring))"'),
    (r'color: "#ff8c00"', 'color: "hsl(var(--chart-1))"'),
    (r'color: "#39ff14"', 'color: "hsl(var(--chart-5))"'),
    (r'color: "#ff6e27"', 'color: "hsl(var(--destructive))"'),
]

# Specific rgba replacements in inline styles and JS
RGBA_REPLACEMENTS = [
    (r'rgba\(0, 240, 255, ', 'oklch(from var(--primary) l c h / '),
    (r'rgba\(255, 45, 149, ', 'oklch(from var(--destructive) l c h / '),
    (r'rgba\(180, 77, 255, ', 'oklch(from var(--ring) l c h / '),
    (r'rgba\(57, 255, 20, ', 'oklch(from var(--chart-5) l c h / '),
    (r'rgba\(255, 140, 0, ', 'oklch(from var(--chart-1) l c h / '),
]

def process_file(filepath):
    """Process a single file, applying all replacements."""
    with open(filepath, 'r', encoding='utf-8') as f:
        content = f.read()

    original = content

    # Apply Tailwind class replacements
    for pattern, replacement in CLASS_REPLACEMENTS:
        content = re.sub(pattern, replacement, content)

    # Apply shadow replacements
    for pattern, replacement in SHADOW_REPLACEMENTS:
        content = re.sub(pattern, replacement, content)

    # Apply inline style replacements
    for pattern, replacement in INLINE_STYLE_REPLACEMENTS:
        content = re.sub(pattern, replacement, content)

    # Apply inline color replacements
    for pattern, replacement in INLINE_COLOR_REPLACEMENTS:
        content = re.sub(pattern, replacement, content)

    # Apply rgba replacements (for remaining rgba patterns in styles/JS)
    for pattern, replacement in RGBA_REPLACEMENTS:
        content = re.sub(pattern, replacement, content)

    if content != original:
        with open(filepath, 'w', encoding='utf-8') as f:
            f.write(content)
        return True
    return False

def find_files(root_dir, extensions=('.tsx', '.ts', '.css')):
    """Find all files with given extensions."""
    files = []
    for dirpath, dirnames, filenames in os.walk(root_dir):
        # Skip node_modules
        dirnames[:] = [d for d in dirnames if d != 'node_modules']
        for filename in filenames:
            if any(filename.endswith(ext) for ext in extensions):
                filepath = os.path.join(dirpath, filename)
                if not should_exclude(filepath):
                    files.append(filepath)
    return sorted(files)

def main():
    root = os.path.join(os.path.dirname(os.path.dirname(os.path.abspath(__file__))), 'src')
    if len(sys.argv) > 1:
        root = sys.argv[1]

    print(f"Scanning: {root}")
    files = find_files(root)
    print(f"Found {len(files)} files to process")

    modified = []
    for filepath in files:
        if process_file(filepath):
            rel = os.path.relpath(filepath, os.path.dirname(root))
            modified.append(rel)
            print(f"  MODIFIED: {rel}")

    print(f"\nTotal files modified: {len(modified)}")
    return modified

if __name__ == '__main__':
    main()
