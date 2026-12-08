import { defineConfig } from "vitest/config";

export default defineConfig({
  test: {
    projects: ["packages/*", "apps/api", "apps/admin", "apps/participant"],
    passWithNoTests: true,
  },
});
