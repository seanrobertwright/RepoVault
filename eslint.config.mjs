import { defineConfig, globalIgnores } from "eslint/config";
import nextVitals from "eslint-config-next/core-web-vitals";
import nextTs from "eslint-config-next/typescript";

// The copy of eslint-plugin-jsx-a11y that eslint-config-next already registers.
// Flat config rejects a second copy under the same name.
const jsxA11y = nextVitals.find((config) => config.plugins?.["jsx-a11y"]).plugins[
  "jsx-a11y"
];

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
      // Asks for next/image, which the UI can't use.
      "@next/next/no-img-element": "off",
    },
  },
  // A standalone CommonJS script that Claude Code runs directly.
  {
    files: ["statusline/**/*.js"],
    rules: { "@typescript-eslint/no-require-imports": "off" },
  },
  // The UI is built by Vite, so only the server's code imports Next.js. A folder with both
  // kinds, like src/lib, counts as UI until a file is named here.
  {
    files: ["src/**/*.{ts,tsx}"],
    ignores: [
      "src/app/**",
      "src/__tests__/**",
      "src/lib/auth.ts",
      "src/lib/pages/**",
      "src/lib/security/review.ts",
      "src/lib/with-github-session.ts",
      "src/lib/__tests__/with-github-session.test.ts",
      "src/proxy.ts",
    ],
    rules: {
      "no-restricted-imports": ["error", { patterns: [NEXT_IMPORTS] }],
      "no-restricted-syntax": ["error", ...NEXT_DYNAMIC_IMPORTS],
    },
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
            NEXT_IMPORTS,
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
    // Local RLM Navigator tool files (gitignored)
    ".rlm/**",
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
