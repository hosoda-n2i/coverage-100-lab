// ESLint config used only by `npm run lint:tests`. It applies three rules to tests/:
//   vitest/expect-expect          a test with no assertion
//   vitest/no-conditional-in-test an expect that may not run, depending on a condition
//   local/expect-uses-value       an expect whose argument is made of constants only
// Plugins of the main config are registered (with no rules) so that eslint-disable
// comments for their rules do not cause "rule not found" errors.
import vitest from '@vitest/eslint-plugin'
import tseslint from 'typescript-eslint'
import baseConfig from './eslint.config.js'
import expectUsesValue from './eslint-rules/expect-uses-value.js'

const basePlugins = Object.assign({}, ...baseConfig.map((c) => c.plugins ?? {}))

export default [
  {
    files: ['tests/**/*.{ts,tsx}'],
    languageOptions: { parser: tseslint.parser },
    linterOptions: { reportUnusedDisableDirectives: 'off' },
    plugins: {
      ...basePlugins,
      vitest,
      local: { rules: { 'expect-uses-value': expectUsesValue } },
    },
    rules: {
      'vitest/expect-expect': 'error',
      'vitest/no-conditional-in-test': 'error',
      'local/expect-uses-value': 'error',
    },
  },
]
