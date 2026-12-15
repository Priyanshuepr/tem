import js from '@eslint/js'
import globals from 'globals'
import reactHooks from 'eslint-plugin-react-hooks'
import reactRefresh from 'eslint-plugin-react-refresh'
import tseslint from 'typescript-eslint'
import { defineConfig, globalIgnores } from 'eslint/config'

export default defineConfig([
  globalIgnores(['dist']),
  {
    files: ['**/*.{ts,tsx}'],
    extends: [
      js.configs.recommended,
      tseslint.configs.recommended,
      reactHooks.configs.flat.recommended,
      reactRefresh.configs.vite,
    ],
    languageOptions: {
      ecmaVersion: 2020,
      globals: globals.browser,
    },
    rules: {
      // EVENTORA loads all data from authenticated serverless functions. The
      // React Compiler lint rule `set-state-in-effect` assumes compiler-managed
      // reactivity and flags every legitimate async fetch + loading-state effect.
      // We keep the rule disabled but still enforce rules-of-hooks, exhaustive-deps,
      // purity, immutability and static-components.
      'react-hooks/set-state-in-effect': 'off',
      // Shared modules intentionally co-locate a small component with its hooks
      // and constants (e.g. ui.tsx exports ToastProvider + useToast).
      'react-refresh/only-export-components': 'off',
    },
  },
])
