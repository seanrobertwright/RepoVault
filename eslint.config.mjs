import { defineConfig, globalIgnores } from "eslint/config";
import nextVitals from "eslint-config-next/core-web-vitals";
import nextTs from "eslint-config-next/typescript";

// The copy of eslint-plugin-jsx-a11y that eslint-config-next already registers.
// Flat config rejects a second copy under the same name.
const jsxA11y = nextVitals.find((config) => config.plugins?.["jsx-a11y"]).plugins[
  "jsx-a11y"
];

const eslintConfig = defineConfig([
  { linterOptions: { reportUnusedDisableDirectives: "error" } },
  ...nextVitals,
  ...nextTs,
  // Accessibility, unused code and dead code are errors. Correctness rules keep
  // their upstream severity: to accept an exception, suppress it on the line or in the
  // file that needs it, never here.
  {
    files: ["**/*.{js,jsx,mjs,ts,tsx,mts,cts}"],
    rules: {
      ...jsxA11y.flatConfigs.recommended.rules,
      // `role` on our own components is a chat role, not an ARIA one.
      "jsx-a11y/aria-role": ["error", { ignoreNonDOM: true }],
      // Labels wrap their text in nested elements, so look deeper than two levels.
      "jsx-a11y/label-has-associated-control": ["error", { depth: 5 }],
      "@typescript-eslint/no-unused-vars": [
        "error",
        {
          argsIgnorePattern: "^_",
          varsIgnorePattern: "^_",
          caughtErrorsIgnorePattern: "^_",
          destructuredArrayIgnorePattern: "^_",
          ignoreRestSiblings: true,
        },
      ],
      "@typescript-eslint/no-unused-expressions": "error",
      "no-unreachable": "error",
      "no-unreachable-loop": "error",
      "no-useless-return": "error",
    },
  },
  // A standalone CommonJS script that Claude Code runs directly.
  {
    files: ["statusline/**/*.js"],
    rules: { "@typescript-eslint/no-require-imports": "off" },
  },
  // LAYOUT-01: the pure layout engine must never import Pixi or React.
  // persist.ts is the sole exception (it may import Prisma, but never Pixi/React).
  {
    files: ["src/lib/graph/layout/**/*.ts"],
    ignores: ["src/lib/graph/layout/persist.ts"],
    rules: {
      "no-restricted-imports": [
        "error",
        {
          patterns: [
            {
              group: ["pixi.js", "@pixi/*", "pixi-viewport"],
              message: "LAYOUT-01: layout engine must not import Pixi.",
            },
            {
              group: ["react", "react-dom", "react/*"],
              message: "LAYOUT-01: layout engine must not import React.",
            },
          ],
        },
      ],
    },
  },
  // The Vite shell replaces the Next.js UI, so its own code never imports Next.js.
  // Components shared by both still do, through src/shell/next-stand-in.
  {
    files: ["src/shell/**/*.{ts,tsx}"],
    rules: {
      "no-restricted-imports": [
        "error",
        {
          patterns: [
            {
              group: ["next", "next/*", "next-auth", "next-auth/*", "nuqs", "nuqs/*"],
              message: "Use TanStack Router and src/shell/session.ts in the Vite shell.",
            },
          ],
        },
      ],
    },
  },
  // The contract suite must pass against any backend, so it knows only HTTP and the
  // database file.
  {
    files: ["contract/**/*.{ts,mjs}"],
    rules: {
      "no-restricted-imports": [
        "error",
        {
          patterns: [
            {
              group: ["@/*", "**/src/**"],
              message: "The contract suite must not import app code.",
            },
          ],
        },
      ],
    },
  },
  // Override default ignores of eslint-config-next.
  globalIgnores([
    // Default ignores of eslint-config-next:
    ".next/**",
    "out/**",
    "build/**",
    "dist/**",
    // Rust build output
    "target/**",
    "next-env.d.ts",
    // Generated files should not be linted
    "src/generated/**",
    "src/shell/routeTree.gen.ts",
    // Agent worktrees are separate checkouts of this repo
    ".claude/worktrees/**",
    ".worktrees/**",
    // Vendored design prototype, not our code
    "docs/Repository design improvements/**",
  ]),
]);

export default eslintConfig;
