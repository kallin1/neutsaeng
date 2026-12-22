// Stop hook: 코드가 바뀌었는데 그 변경으로 아직 문서 확인을 안 했으면
// Claude 를 한 번 더 돌려 AGENTS.md "문서 갱신" 절차를 밟게 한다.
// 같은 변경으로는 한 번만 묻는다(마지막으로 물은 변경의 해시를 .git 안에 둔다).
// 오류가 나면 아무것도 막지 않고 끝낸다.
import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

const CODE_PATHS = ['src', 'migrations', 'scripts', 'cloudflare.config.ts', 'vite.config.ts', 'index.html'];
const AREAS = [
	['src/worker/routes/', 'src/worker/routes'],
	['src/worker/monitor/', 'src/worker/monitor'],
	['src/worker/ai/', 'src/worker/ai'],
	['src/worker/', 'src/worker'],
	['src/web/', 'src/web'],
	['src/copy/', 'src/copy'],
	['src/shared/', 'src/shared'],
	['migrations/', 'migrations'],
];

function main() {
	const input = JSON.parse(readFileSync(0, 'utf8') || '{}');
	// 이 hook 이 막아서 이어진 응답이면 다시 막지 않는다(무한 반복 방지).
	if (input.stop_hook_active) return;

	const cwd = input.cwd || process.cwd();
	const git = (...args) =>
		execFileSync('git', args, { cwd, encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] }).trim();

	let base = 'HEAD';
	for (const ref of ['origin/develop', 'develop']) {
		try {
			base = git('merge-base', 'HEAD', ref);
			break;
		} catch {}
	}

	const isTest = (f) => /\.test\.ts$|\.test-helper\.ts$/.test(f);
	const tracked = git('diff', '--name-only', base, '--', ...CODE_PATHS).split('\n');
	const untracked = git('ls-files', '--others', '--exclude-standard', '--', ...CODE_PATHS).split('\n');
	const changed = [...new Set([...tracked, ...untracked])].filter((f) => f && !isTest(f)).sort();
	if (changed.length === 0) return;

	const hash = createHash('sha1');
	hash.update(git('diff', base, '--', ...changed.filter((f) => tracked.includes(f))));
	for (const f of changed.filter((f) => !tracked.includes(f))) {
		const p = join(cwd, f);
		hash.update(f);
		if (existsSync(p)) hash.update(readFileSync(p));
	}
	const signature = hash.digest('hex');

	const stateFile = join(git('rev-parse', '--absolute-git-dir'), 'doc-sync-state');
	if (existsSync(stateFile) && readFileSync(stateFile, 'utf8').trim() === signature) return;
	writeFileSync(stateFile, signature);

	const counts = new Map();
	for (const f of changed) {
		const area = AREAS.find(([prefix]) => f.startsWith(prefix))?.[1] ?? f;
		counts.set(area, (counts.get(area) ?? 0) + 1);
	}
	const summary = [...counts].map(([area, n]) => `${area} (${n})`).join(', ');

	const reason = [
		`[문서 갱신 확인] 이 브랜치에서 코드가 바뀌었다: ${summary}.`,
		'AGENTS.md 의 "문서 갱신" 절차를 따른다.',
		'이번 대화에서 바꾸지 않은 변경이어도 이 브랜치의 변경이면 문서와 맞는지 확인한다.',
		'1) "바로 고친다" 항목은 묻지 않고 지금 고친다.',
		'2) "묻고 고친다" 항목이 있으면 어느 문서의 무엇을 어떻게 고칠지 제안하고 사용자 답을 기다린다(아직 고치지 않는다).',
		'3) 고칠 문서가 없으면 그렇다고 한 줄만 쓰고 끝낸다.',
		'작업이 아직 끝나지 않았으면(사용자 답을 기다리는 중 등) 문서 확인은 작업을 끝낼 때 한다고 한 줄만 쓴다.',
	].join('\n');
	process.stdout.write(JSON.stringify({ decision: 'block', reason }));
}

try {
	main();
} catch {
	// 문서 확인 때문에 작업이 막히면 안 된다.
}
