import { defineConfig, globalIgnores } from "eslint/config";
import jsxA11y from "eslint-plugin-jsx-a11y";
import react from "eslint-plugin-react";
import reactHooks from "eslint-plugin-react-hooks";
import globals from "globals";
import tseslint from "typescript-eslint";

const NEXT_MESSAGE =
  "Use src/shell/link.tsx, navigation.ts and session.ts, or TanStack Router.";

// Flat config replaces a rule's options instead of merging them. So every later block that
// sets no-restricted-imports for UI code must repeat this pattern.
const NEXT_IMPORTS = {
  group: ["next", "next/*", "next-auth", "next-auth/*", "nuqs", "nuqs/*"],
  message: NEXT_MESSAGE,
};

// no-restricted-imports only sees import and export statements. These are import("next/link")
// as code, with either kind of quotes, and as a type. \x2F is a slash, which would end the
// selector's pattern.
const NEXT_MODULE = "/^(next|next-auth|nuqs)(\\x2F|$)/";
const NEXT_DYNAMIC_IMPORTS = [
  `ImportExpression > Literal.source[value=${NEXT_MODULE}]`,
  `ImportExpression > TemplateLiteral.source > TemplateElement:first-child[value.raw=${NEXT_MODULE}]`,
  `TSImportType > Literal.source[value=${NEXT_MODULE}]`,
].map((selector) => ({ selector, message: NEXT_MESSAGE }));

const eslintConfig = defineConfig([
  { linterOptions: { reportUnusedDisableDirectives: "error" } },
  // React, its hooks and TypeScript, as the Next.js lint preset set them up before the UI
  // moved to Vite.
  ...tseslint.configs.recommended,
  {
    files: ["**/*.{js,jsx,mjs,ts,tsx,mts,cts}"],
    plugins: { react, "react-hooks": reactHooks, "jsx-a11y": jsxA11y },
    languageOptions: { globals: { ...globals.browser, ...globals.node } },
    settings: { react: { version: "detect" } },
    rules: {
      ...react.configs.recommended.rules,
      ...reactHooks.configs.recommended.rules,
      // React 17's JSX transform needs no React in scope, and TypeScript checks props.
      "react/react-in-jsx-scope": "off",
      "react/prop-types": "off",
      "react/no-unknown-property": "off",
      "react/jsx-no-target-blank": "off",
    },
  },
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
  // The UI is built by Vite, and Next.js is gone, so no code imports it.
  {
    files: ["src/**/*.{ts,tsx}"],
    rules: {
      "no-restricted-imports": ["error", { patterns: [NEXT_IMPORTS] }],
      "no-restricted-syntax": ["error", ...NEXT_DYNAMIC_IMPORTS],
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
  globalIgnores([
    "build/**",
    "dist/**",
    // Rust build output
    "target/**",
    // Local RLM Navigator tool files (gitignored)
    ".rlm/**",
    // Generated files should not be linted
    "src/generated/**",
    "src/shell/routeTree.gen.ts",
    // Agent worktrees are separate checkouts of this repo
    ".claude/worktrees/**",
    ".worktrees/**",
    ".wt/**",
    // Vendored design prototype, not our code
    "docs/Repository design improvements/**",
  ]),
]);

export default eslintConfig;
