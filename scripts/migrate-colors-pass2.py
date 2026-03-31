#!/usr/bin/env python3
"""
Pass 2: Handle bg-[#hex]/opacity, hover:bg-[#hex]/opacity, and other patterns
that the first pass missed because they have opacity modifiers.
"""

import re
import os
import sys

EXCLUDE_PATTERNS = [
    'src/lib/shiki.ts',
    'src/lib/language-colors.ts',
    'src/components/viewer/code-view.tsx',
    'node_modules',
]

def should_exclude(filepath):
    for pattern in EXCLUDE_PATTERNS:
        if pattern in filepath.replace('\\', '/'):
            return True
    return False

# Pattern: (prefix)(#hex)(/opacity_or_rest)
# e.g. bg-[#ff2d95]/15 -> bg-destructive/15
# e.g. hover:bg-[#00f0ff]/10 -> hover:bg-primary/10
# e.g. data-[selected=true]:bg-[#1a1a3a] -> data-[selected=true]:bg-accent

HEX_TO_TOKEN = {
    '#0a0a14': 'background',
    '#12121f': 'secondary',
    '#16162a': 'card',
    '#1a1a2e': 'card',
    '#1a1a3a': 'accent',
    '#2a2a3e': 'muted',
    '#2a2a3a': 'muted',
    '#22223a': 'accent',
    '#e0e0ff': 'foreground',
    '#c0c0d0': 'muted-foreground',
    '#8888aa': 'muted-foreground',
    '#555570': 'muted-foreground',
    '#666680': 'muted-foreground',
    '#00f0ff': 'primary',
    '#ff2d95': 'destructive',
    '#b44dff': 'ring',
    '#ff8c00': 'chart-1',
    '#39ff14': 'chart-5',
    '#ff6e27': 'destructive',
    '#f0c000': 'chart-4',
}

# Tailwind utility prefixes that take color values
UTILITY_PREFIXES = [
    'bg', 'text', 'border', 'ring', 'from', 'to', 'via',
    'fill', 'stroke', 'divide', 'outline', 'decoration',
    'placeholder', 'shadow', 'accent',
]

def replace_arbitrary_hex(content):
    """Replace all Tailwind arbitrary hex values with tokens, including with variant prefixes and opacity."""
    # Match patterns like:
    #   bg-[#hex]  bg-[#hex]/opacity
    #   hover:bg-[#hex]/opacity
    #   data-[selected=true]:bg-[#hex]
    #   prose-code:bg-[#hex]
    #   prose-p:text-[#hex]
    # The regex captures everything before the utility, the utility name, the hex, and optional opacity

    for hex_val, token in HEX_TO_TOKEN.items():
        hex_escaped = hex_val.replace('#', r'\#')
        for prefix in UTILITY_PREFIXES:
            # Pattern with opacity: bg-[#hex]/NN -> bg-token/NN
            pattern = rf'({prefix})-\[{hex_escaped}\](/(\d+))'
            replacement = rf'{prefix}-{token}/\2'
            content = re.sub(pattern, replacement, content)

            # Pattern without opacity: bg-[#hex] -> bg-token (but NOT if followed by /)
            pattern = rf'({prefix})-\[{hex_escaped}\](?!/)'
            replacement = rf'{prefix}-{token}'
            content = re.sub(pattern, replacement, content)

    return content

def replace_inline_color_refs(content):
    """Replace remaining inline hex color references."""
    for hex_val, token in HEX_TO_TOKEN.items():
        # Handle style={{ color: "#hex" }} patterns
        content = content.replace(f'color: "{hex_val}"', f'color: "var(--{token})"')
        content = content.replace(f"color: '{hex_val}'", f'color: "var(--{token})"')
        # Handle borderColor patterns
        content = content.replace(f'borderColor: "{hex_val}"', f'borderColor: "var(--{token})"')
        content = content.replace(f'backgroundColor: "{hex_val}"', f'backgroundColor: "var(--{token})"')
    return content

def replace_remaining_shadows(content):
    """Replace remaining shadow patterns with hardcoded colors."""
    # shadow-[0_0_Npx_rgba(R,G,B,A)] patterns
    content = re.sub(
        r'shadow-\[0_0_\d+px_rgba\(255,45,149,[\d.]+\)\]',
        'shadow-[var(--glow-muted)]',
        content
    )
    content = re.sub(
        r'shadow-\[0_0_\d+px_rgba\(0,240,255,[\d.]+\)\]',
        'shadow-[var(--glow-muted)]',
        content
    )
    content = re.sub(
        r'shadow-\[0_0_\d+px_rgba\(180,77,255,[\d.]+\)\]',
        'shadow-[var(--glow-muted)]',
        content
    )
    content = re.sub(
        r'shadow-\[0_0_\d+px_rgba\(57,255,20,[\d.]+\)\]',
        'shadow-[var(--glow-muted)]',
        content
    )
    content = re.sub(
        r'shadow-\[0_0_\d+px_rgba\(255,140,0,[\d.]+\)\]',
        'shadow-[var(--glow-muted)]',
        content
    )
    # Compound shadow patterns
    content = re.sub(
        r'shadow-\[0_0_\d+px_rgba\(0,240,255,[\d.]+\),0_0_\d+px_rgba\(0,240,255,[\d.]+\)\]',
        'shadow-[var(--glow-muted)]',
        content
    )
    return content

def process_file(filepath):
    with open(filepath, 'r', encoding='utf-8') as f:
        content = f.read()

    original = content
    content = replace_arbitrary_hex(content)
    content = replace_inline_color_refs(content)
    content = replace_remaining_shadows(content)

    if content != original:
        with open(filepath, 'w', encoding='utf-8') as f:
            f.write(content)
        return True
    return False

def find_files(root_dir, extensions=('.tsx', '.ts', '.css')):
    files = []
    for dirpath, dirnames, filenames in os.walk(root_dir):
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

    files = find_files(root)
    print(f"Pass 2: Scanning {len(files)} files")

    modified = []
    for filepath in files:
        if process_file(filepath):
            rel = os.path.relpath(filepath, os.path.dirname(root))
            modified.append(rel)
            print(f"  MODIFIED: {rel}")

    print(f"\nPass 2 total modified: {len(modified)}")

if __name__ == '__main__':
    main()
