/* eslint-env node */
const SIM_DIRS = ['src/core/**', 'src/combat/**', 'src/ai/**', 'src/data/**'];
module.exports = {
  root: true,
  parser: '@typescript-eslint/parser',
  parserOptions: { ecmaVersion: 2022, sourceType: 'module' },
  plugins: ['@typescript-eslint'],
  extends: ['eslint:recommended', 'plugin:@typescript-eslint/recommended', 'prettier'],
  env: { browser: true, es2022: true },
  ignorePatterns: ['dist', 'node_modules', 'dev-dist', 'test-results', 'playwright-report', 'hidden-treasures'],
  rules: {
    '@typescript-eslint/no-explicit-any': 'error',
    '@typescript-eslint/ban-ts-comment': 'error',
    '@typescript-eslint/no-unused-vars': ['error', { argsIgnorePattern: '^_', varsIgnorePattern: '^_' }],
  },
  overrides: [
    {
      // Simulation must stay pure: no three, no DOM, no real time (CLAUDE.md III.3.1).
      files: SIM_DIRS,
      env: { browser: false },
      rules: {
        'no-restricted-imports': ['error', { patterns: ['three', 'three/*', '../render/*', '../audio/*', '../ui/*', '../input/*', '../platform/*'] }],
        'no-restricted-globals': ['error', 'window', 'document', 'performance', 'navigator', 'localStorage', 'requestAnimationFrame', 'AudioContext'],
      },
    },
    { files: ['tools/**', 'tests/**', '*.config.ts'], env: { node: true } },
  ],
};
