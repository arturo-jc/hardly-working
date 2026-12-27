// @ts-check
import eslint from '@eslint/js';
import tseslint from 'typescript-eslint';
import angular from 'angular-eslint';
import ngrx from '@ngrx/eslint-plugin/v9';
import boundaries from 'eslint-plugin-boundaries';
import globals from 'globals';
import { defineConfig, globalIgnores } from 'eslint/config';

export default defineConfig(
  // Never lint build output or dependencies.
  globalIgnores(['out/**', 'dist/**', 'release/**', 'node_modules/**']),

  // Baseline for every TypeScript file in the repo (Electron host, core, shared,
  // surfaces, and the Angular renderer). `no-undef` is disabled per the
  // typescript-eslint recommendation — the compiler already checks it, and
  // leaving it on produces false positives on ambient/DOM/Node types.
  {
    files: ['**/*.ts'],
    extends: [eslint.configs.recommended, tseslint.configs.recommended],
    rules: {
      'no-undef': 'off',
      // Allow a leading underscore to mark an intentionally-unused throwaway
      // argument, caught error, or leading array-destructure slot — the
      // standard ESLint convention. Deliberately NO `varsIgnorePattern`: an
      // unused standalone variable should be removed, not underscored.
      // `ignoreRestSiblings` still permits the object-key omit idiom
      // (`const { [k]: _, ...rest } = obj`), which is structurally intentional.
      '@typescript-eslint/no-unused-vars': [
        'error',
        {
          argsIgnorePattern: '^_',
          caughtErrorsIgnorePattern: '^_',
          destructuredArrayIgnorePattern: '^_',
          ignoreRestSiblings: true,
        },
      ],
    },
  },

  // Angular renderer: layer the standard angular-eslint TypeScript rules on top
  // and process inline component templates so they get template linting too.
  {
    files: ['src/renderer/**/*.ts'],
    extends: [
      angular.configs.tsRecommended,
      ...ngrx.configs.store,
      ...ngrx.configs.effects,
      ...ngrx.configs.operators,
    ],
    processor: angular.processInlineTemplates,
    rules: {
      '@angular-eslint/directive-selector': [
        'error',
        { type: 'attribute', prefix: 'app', style: 'camelCase' },
      ],
      '@angular-eslint/component-selector': [
        'error',
        { type: 'element', prefix: 'app', style: 'kebab-case' },
      ],
    },
  },

  // Angular templates (external HTML files).
  {
    files: ['src/renderer/**/*.html'],
    extends: [angular.configs.templateRecommended, angular.configs.templateAccessibility],
  },

  // Architecture boundaries (see AGENTS.md "Process split"). Elements are
  // matched top-down, so the more specific `core-db` must precede `core`.
  // `partialMatch: false` anchors patterns to the project root — without it
  // they match right-to-left, which misclassifies e.g. src/renderer/src/app
  // as `app`. Imports are resolved to real files (the TS resolver also
  // handles the renderer-only `@shared/*` alias), so relative-path depth
  // doesn't matter.
  {
    files: ['src/**/*.ts', 'src/**/*.mjs'],
    plugins: { boundaries },
    settings: {
      'boundaries/elements': [
        { type: 'shared', pattern: 'src/shared', partialMatch: false },
        { type: 'core-db', pattern: 'src/core/db', partialMatch: false },
        { type: 'core', pattern: 'src/core', partialMatch: false },
        { type: 'diagnostics', pattern: 'src/diagnostics', partialMatch: false },
        { type: 'surfaces', pattern: 'src/surfaces', partialMatch: false },
        { type: 'app', pattern: 'src/app', partialMatch: false },
        { type: 'renderer', pattern: 'src/renderer', partialMatch: false },
      ],
      'import/resolver': {
        typescript: {
          project: ['tsconfig.node.json', 'tsconfig.web.json'],
          noWarnOnMultipleProjects: true,
        },
      },
    },
    rules: {
      // One rule covers both the internal layer matrix and the package bans
      // (checkAllOrigins extends checking to external/builtin imports).
      // Policies are last-write-wins: later policies override earlier ones.
      'boundaries/dependencies': [
        'error',
        {
          default: 'disallow',
          checkAllOrigins: true,
          policies: [
            // Baseline: npm packages and Node builtins are allowed anywhere;
            // specific bans below override this. (The explicit `to:` wrapper
            // matters — without an outer `from`, a bare entity selector in
            // `allow` is interpreted as the from side.)
            { allow: { to: { module: { origin: ['external', 'core'] } } } },

            // The internal layer matrix (see AGENTS.md "Process split").
            {
              from: { element: { type: 'core-db' } },
              allow: { element: { type: 'shared' } },
            },
            {
              from: { element: { type: 'core' } },
              allow: { element: { type: ['core-db', 'shared'] } },
            },
            {
              from: { element: { type: 'diagnostics' } },
              allow: { element: { type: ['core-db', 'shared'] } },
            },
            {
              from: { element: { type: 'surfaces' } },
              allow: { element: { type: ['core', 'core-db', 'diagnostics', 'shared'] } },
            },
            {
              from: { element: { type: 'app' } },
              allow: {
                element: { type: ['core', 'core-db', 'diagnostics', 'surfaces', 'shared'] },
              },
            },
            {
              from: { element: { type: 'renderer' } },
              allow: { element: { type: 'shared' } },
            },

            // Package bans: only the Electron host may touch electron; only
            // the DB layer may touch the driver; the renderer runs in a
            // browser context.
            {
              from: {
                element: {
                  type: ['shared', 'core-db', 'core', 'diagnostics', 'surfaces', 'renderer'],
                },
              },
              disallow: { module: { source: 'electron' } },
              message: "only src/app may import 'electron'",
            },
            {
              from: {
                element: {
                  type: ['shared', 'core', 'diagnostics', 'surfaces', 'app', 'renderer'],
                },
              },
              disallow: { module: { source: 'better-sqlite3' } },
              message:
                "only src/core/db (and the chrome-history-reader, which opens the browser's own history DB) may import 'better-sqlite3'",
            },
            // The one sanctioned non-core-db driver use: reading Chrome's
            // own history sqlite file.
            {
              from: { file: { path: 'src/core/ingest/browser/chrome-history-reader.ts' } },
              allow: { module: { source: 'better-sqlite3' } },
            },
            {
              from: { element: { type: 'renderer' } },
              disallow: [
                { module: { origin: 'core' } },
                { module: { source: 'drizzle-orm' } },
              ],
              message: 'the renderer is browser-only — reach main-process state via window.api',
            },
          ],
        },
      ],
    },
  },

  // Node-pure ESM helpers (diagnostics, CLI, MCP, shared query builder). These
  // are plain JavaScript, so they use the default parser plus Node globals.
  {
    files: ['**/*.mjs'],
    extends: [eslint.configs.recommended],
    languageOptions: {
      globals: { ...globals.node },
    },
  },
);
