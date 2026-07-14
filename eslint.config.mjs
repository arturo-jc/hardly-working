// @ts-check
import eslint from '@eslint/js';
import tseslint from 'typescript-eslint';
import angular from 'angular-eslint';
import ngrx from '@ngrx/eslint-plugin/v9';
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
