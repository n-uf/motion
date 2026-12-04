// @ts-check
import { defineConfig, globalIgnores } from "eslint/config";
import js from "@eslint/js";
import tseslint from "typescript-eslint";
import astro from "eslint-plugin-astro";
import globals from "globals";
import comments from "@eslint-community/eslint-plugin-eslint-comments";

// Files a tsconfig covers get type information; the rest get the syntax-only rules.
const typedGroups = [
  { files: ["packages/motion/**/*.ts"], project: "packages/motion/tsconfig.test.json" },
  // The one type test against lib.dom has its own program (later groups win for the files they name).
  { files: ["packages/motion/test/paged-swipe-on.dom-types.ts"], project: "packages/motion/tsconfig.dom.json" },
  { files: ["packages/placement/**/*.ts"], project: "packages/placement/tsconfig.test.json" },
  { files: ["packages/docking/**/*.ts"], project: "packages/docking/tsconfig.test.json" },
  { files: ["apps/lab/**/*.ts"], project: "apps/lab/tsconfig.json" },
  // The site's lint program is its tsconfig widened to every .ts in src: the content files read `astro:content`, whose
  // types `astro sync` writes into .astro/ (the lint script runs it first), and the .mjs they import are read as JS.
  { files: ["apps/web/src/**/*.ts"], project: "apps/web/tsconfig.lint.json" },
  // The recorders' shared helpers are in every package's test program (its record/ files import them).
  { files: ["record/**/*.ts"], project: "packages/motion/tsconfig.test.json" },
];
const typedFiles = typedGroups.flatMap((g) => g.files);
// An .astro file's script blocks are linted as virtual .ts files under its name; no tsconfig holds them.
const untyped = ["**/*.astro/**"];

export default defineConfig([
  globalIgnores(["**/dist/**", "**/node_modules/**", "**/.astro/**", "**/.claude/**", "**/.vercel/**", "**/coverage/**", "apps/web/public/**"]),
  { linterOptions: { reportUnusedDisableDirectives: "error" } },
  // A finding is kept only one line at a time, by rule, with its reason (`eslint-disable-next-line <rule> -- <reason>`):
  // no file-wide or range disable, no rule switched off or changed in a comment, no disable of every rule, none without a reason.
  {
    plugins: { "@eslint-community/eslint-comments": comments },
    rules: {
      "@eslint-community/eslint-comments/no-use": ["error", { allow: ["eslint-disable-next-line", "eslint-disable-line"] }],
      "@eslint-community/eslint-comments/no-unlimited-disable": "error",
      "@eslint-community/eslint-comments/require-description": "error",
    },
  },
  js.configs.recommended,

  // Every source file kind is linted, so a new .tsx, .mts or .jsx is not skipped.
  { files: ["**/*.{ts,tsx,mts,cts,js,jsx,mjs,cjs,astro}"] },
  // Syntax-only for every TypeScript file; the typed groups add on top.
  { files: ["**/*.{ts,tsx,mts,cts}"], extends: [tseslint.configs.recommended] },
  ...typedGroups.map((g) => ({
    files: g.files,
    ignores: untyped,
    extends: [tseslint.configs.recommendedTypeChecked],
    languageOptions: { parserOptions: { project: g.project, tsconfigRootDir: import.meta.dirname } },
  })),

  {
    files: typedFiles,
    ignores: untyped,
    rules: {
      "@typescript-eslint/switch-exhaustiveness-check": ["error", { considerDefaultExhaustiveForUnions: true }],
      "@typescript-eslint/no-deprecated": "error",
      "@typescript-eslint/prefer-promise-reject-errors": "error",
      "@typescript-eslint/no-misused-spread": "error",
      "@typescript-eslint/no-dynamic-delete": "error",

      // Off for now: these five only remove noise and cannot show a bug, and the first two report about 3,900 false
      // findings until `noUncheckedIndexedAccess` is on in the tsconfigs. They can come back together with that flag.
      "@typescript-eslint/no-unnecessary-type-assertion": "off",
      "@typescript-eslint/no-unnecessary-condition": "off",
      "@typescript-eslint/no-unnecessary-template-expression": "off",
      "@typescript-eslint/no-unnecessary-type-arguments": "off",
      "@typescript-eslint/no-unnecessary-type-conversion": "off",
    },
  },
  { rules: { eqeqeq: ["error", "always", { null: "ignore" }] } },
  // `console` stays out of libraries, lab and tests (an `eslint-disable-next-line no-console -- <reason>` marks the few
  // that print on purpose).
  {
    files: ["packages/**/*.ts", "apps/lab/**/*.ts", "apps/web/src/{islands,demos}/**/*.ts"],
    ignores: ["packages/*/record/**"],
    rules: { "no-console": "error" },
  },
  {
    files: ["**/*.{ts,tsx,mts,cts}"],
    rules: {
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
    },
  },

  // The record files drive whatever API a past commit had: `any` on purpose.
  {
    files: ["packages/*/record/**/*.ts"],
    rules: {
      "@typescript-eslint/no-unsafe-assignment": "off",
      "@typescript-eslint/no-unsafe-member-access": "off",
      "@typescript-eslint/no-unsafe-call": "off",
      "@typescript-eslint/no-unsafe-return": "off",
      "@typescript-eslint/no-unsafe-argument": "off",
    },
  },
  // Tests: `(t += 16)` clock advances and vi.fn() mocks typed `any` are by design.
  {
    files: ["packages/*/test/**/*.ts", "packages/*/src/**/__tests__/**/*.ts", "packages/*/src/testing/**/*.ts"],
    rules: { "no-useless-assignment": "off", "@typescript-eslint/no-unsafe-return": "off" },
  },

  ...astro.configs.recommended,
  // <script is:inline> blocks are plain browser JS for old engines: `var`, `catch (e) {}`.
  {
    files: ["**/*.astro/**"],
    rules: { "no-var": "off", "no-empty": "off", "@typescript-eslint/no-unused-vars": "off", "no-unused-vars": "off" },
  },

  { files: ["apps/lab/**", "apps/web/src/**"], languageOptions: { globals: { ...globals.browser } } },
  {
    files: [
      "**/*.mjs",
      "scripts/**",
      "packages/*/{test,bench,record,scripts}/**",
      "apps/web/scripts/**",
      "**/*.config.*",
      "**/vitest.config.ts",
      "**/tsup.config.ts",
    ],
    languageOptions: { globals: { ...globals.node } },
  },
  { files: ["**/*.cjs"], languageOptions: { sourceType: "commonjs", globals: { ...globals.node } } },
]);
