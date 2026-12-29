/**
 * Import a Glean-exported Book_PartN_*.md from Downloads into src/content/docs/part-N/.
 *
 * Usage:
 *   node scripts/import-book-part.mjs 4 ~/Downloads/Book_Part4_Skills_Harness_Sandbox.md skills.md
 *
 * Strips: glean_provenance frontmatter, duplicate # Part N H1, Co-authored with AI from Glean footer.
 */
import { readFileSync, writeFileSync, mkdirSync } from 'node:fs';
import { join } from 'node:path';

const partNum = process.argv[2];
const sourcePath = process.argv[3];
const outFileName = process.argv[4];

if (!partNum || !sourcePath || !outFileName) {
	console.error(
		'Usage: node scripts/import-book-part.mjs <partNum> <source.md> <outFileName.md>',
	);
	process.exit(1);
}

let body = readFileSync(sourcePath, 'utf8');

if (body.startsWith('---\n')) {
	const end = body.indexOf('\n---\n', 4);
	if (end !== -1) body = body.slice(end + 5);
}

body = body.replace(/^# Part \d+[ —:][^\n]*\n+(-{3,}\n+)?/, '');
body = body.replace(/<!-- -->/g, '');
body = body.replace(/\n\*Co-authored with AI from Glean[^\n]*\s*$/m, '').trimEnd() + '\n';

const titleLine = readFileSync(sourcePath, 'utf8').match(/^# (Part \d+[ —:][^\n]+)/m)?.[1];
const title = titleLine?.replace(/^Part (\d+):\s*/, 'Part $1 — ') ?? `Part ${partNum}`;

const frontmatter = `---
title: ${title}
description: TODO — set a one-line reader summary in frontmatter.
sidebar:
  order: 1
---

`;

const outDir = join(process.cwd(), `src/content/docs/part-${partNum}`);
mkdirSync(outDir, { recursive: true });
const outPath = join(outDir, outFileName.endsWith('.md') ? outFileName : `${outFileName}.md`);
writeFileSync(outPath, frontmatter + body, 'utf8');
console.log('Wrote', outPath);
console.log('Remember: set description in frontmatter and run npm run build');