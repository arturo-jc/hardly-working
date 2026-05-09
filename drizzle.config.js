import { defineConfig } from 'drizzle-kit';
import { mkdirSync } from 'node:fs';
import { DB_DIR, DB_PATH } from './src/shared/app-paths.mjs';
mkdirSync(DB_DIR, { recursive: true });
// drizzle-kit uses a separate driver for `push` than the runtime. Runtime is
// still `better-sqlite3` (rebuilt for Electron's Node ABI by postinstall);
// here we point drizzle-kit at libsql-the-JS-client so it can run under
// system Node without a native-module ABI clash. Both speak SQLite.
export default defineConfig({
    schema: './src/main/db/schema.ts',
    dialect: 'turso',
    dbCredentials: {
        url: `file:${DB_PATH}`,
    },
});
