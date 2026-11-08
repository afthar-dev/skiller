import { defineConfig, globalIgnores } from "eslint/config";
import nextVitals from "eslint-config-next/core-web-vitals";
import nextTs from "eslint-config-next/typescript";

const eslintConfig = defineConfig([
  ...nextVitals,
  ...nextTs,
  {
    // A feature may be imported only through its index.ts: `@/features/<name>`.
    // Inside a feature, use relative imports. The one exception is `@/features/<name>/server`: server-only reads (they import
    // `server-only`), which would break any client component if they were re-exported from index.ts.
    rules: {
      "no-restricted-imports": [
        "error",
        {
          patterns: [
            {
              group: ["@/features/*/*", "!@/features/*/server"],
              message: "Import a feature only through its index.ts (@/features/<name>).",
            },
          ],
        },
      ],
    },
  },
  {
    // Playwright fixtures take a callback named `use`, which the hooks rule mistakes for React's.
    files: ["e2e/**"],
    rules: { "react-hooks/rules-of-hooks": "off" },
  },
  globalIgnores([".next/**", ".next-e2e/**", "test-results/**", "playwright-report/**", "out/**", "build/**", "next-env.d.ts", "src/lib/api/schema.gen.ts", "coverage/**"]),
]);

export default eslintConfig;
