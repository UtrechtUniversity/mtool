import js from "@eslint/js";
import reactHooks from "eslint-plugin-react-hooks";
import globals from "globals";
import tseslint from "typescript-eslint";

export default tseslint.config(
  {
    ignores: [
      "**/node_modules/**", "**/build/**", "**/dist/**", "**/.react-router/**",
      "playwright-report/**", "test-results/**",
      // Reference code of the previous versions, not in git.
      "legacy/**",
    ],
  },
  js.configs.recommended,
  ...tseslint.configs.recommended,
  {
    languageOptions: { globals: { ...globals.node } },
  },
  {
    files: ["apps/admin/**/*.{ts,tsx}", "apps/participant/**/*.{ts,tsx}", "packages/ui/**/*.{ts,tsx}"],
    languageOptions: { globals: { ...globals.browser } },
    plugins: { "react-hooks": reactHooks },
    rules: reactHooks.configs.recommended.rules,
  },
  {
    files: ["apps/participant/sw/**/*.js"],
    languageOptions: { globals: { ...globals.serviceworker } },
  },
);
