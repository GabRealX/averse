import path from 'node:path';
import {defineWorkersConfig, readD1Migrations} from '@cloudflare/vitest-pool-workers/config';

export default defineWorkersConfig(async () => {
  const migrations = await readD1Migrations(path.join(import.meta.dirname, 'migrations'));
  return {
    test: {
      setupFiles: ['./test/apply-migrations.js'],
      poolOptions: {
        workers: {
          wrangler: { configPath: './wrangler.toml' },
          miniflare: {
            bindings: {
              TEST_MIGRATIONS: migrations,
              QUOTA_BYTES: '8192',
              INVITE_SECRET: 'dev-invite-secret-local',
              SESSION_SECRET: 'dev-session-secret-local-not-for-prod',
              ALLOWED_ORIGINS: 'https://gabrealx.github.io,http://localhost,http://127.0.0.1'
            }
          }
        }
      }
    }
  };
});
