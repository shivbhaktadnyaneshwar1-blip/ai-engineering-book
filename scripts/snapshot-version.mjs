#!/usr/bin/env node
/**
 * Freeze the current docs into archive/ + a browsable copy under src/content/docs/versions/.
 * Updates src/data/versions.json and CHANGELOG.md.
 *
 * Usage:
 *   npm run version:snapshot -- --tag v0.2.0 --summary "Part 1 draft"
 *   npm run version:snapshot -- --tag v0.2.0 --summary "..." --git-tag
 */
import { cpSync, existsSync, mkdirSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { execSync } from 'node:child_process';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const docsSrc = join(root, 'src/content/docs');
const archiveRoot = join(root, 'archive/snapshots');
const versionsJsonPath = join(root, 'src/data/versions.json');
const changelogPath = join(root, 'CHANGELOG.md');

function parseArgs(argv) {
	const out = { tag: '', summary: '', gitTag: false };
	for (let i = 0; i < argv.length; i++) {
		const a = argv[i];
		if (a === '--tag') out.tag = argv[++i] ?? '';
		else if (a === '--summary') out.summary = argv[++i] ?? '';
		else if (a === '--git-tag') out.gitTag = true;
	}
	return out;
}

const { tag, summary, gitTag } = parseArgs(process.argv.slice(2));
if (!tag || !/^v\d+\.\d+\.\d+$/.test(tag)) {
	console.error('Provide --tag vX.Y.Z (example: v0.2.0)');
	process.exit(1);
}
if (!summary.trim()) {
	console.error('Provide --summary "what changed"');
	process.exit(1);
}

const date = new Date().toISOString().slice(0, 10);
/** Starlight turns `v0.1.0` into `v010`; use dashed folders for stable URLs. */
const slug = tag.replace(/\./g, '-');
const destArchive = join(archiveRoot, slug);
const destSite = join(docsSrc, 'versions', slug);

if (existsSync(destArchive)) {
	console.error(`Archive already exists: ${destArchive}`);
	process.exit(1);
}

/** Browsable snapshot: chapter folders only (no meta/MDX that imports repo paths). */
function copyChapterSnapshot(src, dest) {
	mkdirSync(dest, { recursive: true });
	const partDirs = readdirSync(src, { withFileTypes: true })
		.filter((d) => d.isDirectory() && /^part-\d+/.test(d.name))
		.map((d) => d.name);
	for (const name of partDirs) {
		cpSync(join(src, name), join(dest, name), { recursive: true });
	}
}

mkdirSync(destArchive, { recursive: true });
cpSync(docsSrc, join(destArchive, 'content'), {
	recursive: true,
	filter: (src) => !src.includes(`${join('docs', 'versions')}${join.sep}`),
});

copyChapterSnapshot(docsSrc, destSite);

const versions = JSON.parse(readFileSync(versionsJsonPath, 'utf8'));
versions.current = tag;
const entry = { tag, slug, date, summary, docsPath: 'part-0/foundations' };
const withoutDup = (versions.snapshots ?? []).filter((s) => s.tag !== tag);
versions.snapshots = [entry, ...withoutDup].sort((a, b) => b.tag.localeCompare(a.tag, undefined, { numeric: true }));
writeFileSync(versionsJsonPath, `${JSON.stringify(versions, null, 2)}\n`);

const changelogBlock = `## ${tag} — ${date}\n\n${summary}\n\n- Snapshot: \`archive/snapshots/${tag}/\`\n- On-site copy: \`/versions/${slug}/\`\n\n`;
let changelog = existsSync(changelogPath) ? readFileSync(changelogPath, 'utf8') : '# Changelog\n\n';
if (!changelog.startsWith('# Changelog')) changelog = `# Changelog\n\n${changelog}`;
const insertAt = changelog.indexOf('\n\n') >= 0 ? changelog.indexOf('\n\n') + 2 : changelog.length;
changelog = changelog.slice(0, insertAt) + changelogBlock + changelog.slice(insertAt);
writeFileSync(changelogPath, changelog);

console.log(`Snapshot ${tag} written to:\n  ${destArchive}\n  ${destSite}`);

if (gitTag) {
	execSync(`git tag -a ${tag} -m "${summary.replace(/"/g, '\\"')}"`, { cwd: root, stdio: 'inherit' });
	console.log(`Git annotated tag ${tag} created (push with: git push origin ${tag})`);
}