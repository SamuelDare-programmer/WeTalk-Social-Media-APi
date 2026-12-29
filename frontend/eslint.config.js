import { createRequire } from "module";
import js from "@eslint/js";
import globals from "globals";
import reactHooks from "eslint-plugin-react-hooks";
import { defineConfig, globalIgnores } from "eslint/config";

const require = createRequire(import.meta.url);
const nextConfigRequire = createRequire(require.resolve("eslint-config-next"));
const nextPlugin = nextConfigRequire("@next/eslint-plugin-next");
const tsParser = nextConfigRequire("@typescript-eslint/parser");

export default defineConfig([
    globalIgnores([
        "dist",
        ".next",
        "node_modules",
        "playwright-report",
        "test-results",
        "next-env.d.ts",
    ]),
    {
        files: ["**/*.{js,jsx,mjs}"],
        plugins: {
            "@next/next": nextPlugin,
        },
        extends: [
            js.configs.recommended,
            reactHooks.configs.flat.recommended,
        ],
        languageOptions: {
            ecmaVersion: "latest",
            sourceType: "module",
            globals: {
                ...globals.browser,
                ...globals.node,
            },
            parserOptions: {
                ecmaFeatures: { jsx: true },
            },
        },
        rules: {
            ...nextPlugin.configs.recommended.rules,
            ...nextPlugin.configs["core-web-vitals"].rules,
            "no-unused-vars": "off",
            "react-hooks/set-state-in-effect": "off",
            "@next/next/no-img-element": "off",
        },
    },
    {
        files: ["**/*.{ts,tsx}"],
        plugins: {
            "@next/next": nextPlugin,
        },
        extends: [reactHooks.configs.flat.recommended],
        languageOptions: {
            parser: tsParser,
            ecmaVersion: "latest",
            sourceType: "module",
            globals: {
                ...globals.browser,
                ...globals.node,
            },
            parserOptions: {
                ecmaFeatures: { jsx: true },
            },
        },
        rules: {
            ...nextPlugin.configs.recommended.rules,
            ...nextPlugin.configs["core-web-vitals"].rules,
            "no-unused-vars": "off",
            "react-hooks/set-state-in-effect": "off",
            "@next/next/no-img-element": "off",
        },
    },
]);
