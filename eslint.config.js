// @ts-check
import js from "@eslint/js";
import tseslint from "typescript-eslint";
import prettier from "eslint-config-prettier";
import globals from "globals";

export default tseslint.config(
  {
    ignores: [
      "node_modules",
      "extension/dist",
      "eval/results",
      "eval/fixtures/**/*.html",
      "store/dist",
      "coverage",
    ],
  },
  // New code: strict TypeScript.
  {
    files: ["src/**/*.ts", "eval/**/*.ts", "scripts/**/*.ts", "*.config.ts"],
    extends: [
      js.configs.recommended,
      ...tseslint.configs.strictTypeChecked,
      ...tseslint.configs.stylisticTypeChecked,
    ],
    languageOptions: {
      parserOptions: { projectService: true, tsconfigRootDir: import.meta.dirname },
      globals: { ...globals.browser, ...globals.node, chrome: "readonly" },
    },
    rules: {
      "@typescript-eslint/restrict-template-expressions": [
        "error",
        { allowNumber: true, allowBoolean: true },
      ],
      "@typescript-eslint/no-non-null-assertion": "error",
      "no-restricted-properties": [
        "error",
        {
          object: "HTMLFormElement.prototype",
          property: "submit",
          message: "Irreversible: route through ConfirmGate.",
        },
      ],
    },
  },
  // Tests: non-null assertions and casts on DOM lookups are the normal idiom.
  {
    files: ["src/**/*.test.ts"],
    rules: {
      "@typescript-eslint/no-non-null-assertion": "off",
      "@typescript-eslint/non-nullable-type-assertion-style": "off",
      "@typescript-eslint/no-unnecessary-type-assertion": "off",
      "@typescript-eslint/no-confusing-void-expression": "off",
      "@typescript-eslint/no-unnecessary-condition": "off",
      "@typescript-eslint/unbound-method": "off",
    },
  },
  // Legacy extension JS (pre-TypeScript): keep it honest, not pretty. Each file is
  // migrated into src/ over the quarter; until then only real errors fail CI.
  {
    files: ["extension/**/*.js"],
    extends: [js.configs.recommended],
    languageOptions: {
      sourceType: "script",
      globals: { ...globals.browser, ...globals.webextensions, ...globals.node },
    },
    rules: {
      "no-unused-vars": "off",
      "no-empty": "off",
      "no-useless-escape": "off",
      "no-control-regex": "off",
      "no-prototype-builtins": "off",
      "no-redeclare": "off",
      // parser.js, sources.js, status.js and emailscan.js are classic scripts that share
      // top-level functions through the page; ESLint cannot see across them.
      "no-undef": "off",
      "preserve-caught-error": "off",
      "no-misleading-character-class": "off",
      "no-useless-assignment": "off",
    },
  },
  prettier,
);
