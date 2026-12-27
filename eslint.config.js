const { defineConfig } = require('eslint/config');
const expo = require('eslint-config-expo/flat');

module.exports = defineConfig([
  expo,
  // Deno code: it resolves npm: specifiers that ESLint cannot.
  { ignores: ['dist/*', 'desktop/*', 'supabase/functions/*/index.ts'] },
]);
