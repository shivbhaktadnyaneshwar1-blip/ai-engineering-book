/**
 * Workers Builds **Deploy command** (run after `npm run build`).
 * Uploads OAuth secrets from Build variables (CI process.env) onto the Worker via
 * `wrangler deploy --secrets-file`, so runtime `env.GOOGLE_*` works at request time.
 */
import { spawnSync } from 'node:child_process';
import { writeFileSync, unlinkSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

const OAUTH_SECRET_NAMES = ['GOOGLE_CLIENT_ID', 'GOOGLE_CLIENT_SECRET', 'SESSION_SECRET'];

function run(args) {
	const r = spawnSync('npx', args, { stdio: 'inherit', shell: false });
	if (r.status !== 0) process.exit(r.status ?? 1);
}

const values = Object.fromEntries(
	OAUTH_SECRET_NAMES.map((name) => [name, process.env[name]?.trim() ?? '']),
);
const allSet = OAUTH_SECRET_NAMES.every((name) => values[name]);

const deployArgs = ['wrangler', 'deploy'];
if (allSet) {
	const filePath = join(tmpdir(), `wrangler-oauth-${Date.now()}.env`);
	const lines = OAUTH_SECRET_NAMES.map((name) => `${name}=${values[name]}`).join('\n');
	writeFileSync(filePath, `${lines}\n`, { mode: 0o600 });
	deployArgs.push('--secrets-file', filePath);
	try {
		run(deployArgs);
	} finally {
		unlinkSync(filePath);
	}
} else {
	const missing = OAUTH_SECRET_NAMES.filter((name) => !values[name]);
	console.warn(
		`[wrangler-deploy] Missing in Build env: ${missing.join(', ')}. ` +
			'Set under Settings → Build → Build variables and secrets.',
	);
	run(deployArgs);
}