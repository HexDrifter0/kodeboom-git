import { describe, expect, it } from 'vitest';
import { friendly, RULES, ES_ERRORS } from '../src/errors';
import { runScript, tokenize } from '../src/shell';

const R = 'mkdir p\ncd p\ngit init\n';
const C = R + 'echo a > a.txt\ngit add .\ngit commit -m uno\n';
// Real shell/Git scripts -> the friendly kind their first error must map to.
const SNIPPETS: [string, string][] = [
  ['echo "hola', 'unclosed-quote'],
  ['gti status', 'cmd-not-found'],
  ['git comit -m x', 'git-typo'],
  ['git zzzzzzzz', 'git-typo-none'],
  ['git status', 'not-repo'],
  [C + 'git commit -m dos', 'nothing-to-commit'],
  [C + 'echo b > a.txt\ngit commit', 'no-message'],
  [R + 'git add nada.txt', 'pathspec'],
  ['cd nada', 'no-such-file'],
  ['cat nada.txt', 'no-such-file'],
  ['touch a\ncd a', 'not-dir'],
  ['mkdir d\ncat d', 'is-dir'],
  ['mkdir d\nrm d', 'is-dir'],
  ['mkdir d\nmkdir d', 'file-exists'],
  [C + 'git branch x\ngit branch x', 'branch-exists'],
  [C + 'git branch "a b"', 'bad-branch-name'],
  [C + 'git switch nada', 'invalid-ref'],
  [C + 'git merge nada', 'invalid-ref'],
  [R + 'git log', 'no-commits'],
  [R + 'git branch x', 'no-commits'],
  [C + 'git switch -c x\necho b > a.txt\ngit commit -am b\ngit switch main\necho c > a.txt\ngit switch x', 'overwritten'],
  [C + 'git switch -c x\necho b > a.txt\ngit commit -am b\ngit switch main\necho c > a.txt\ngit commit -am c\ngit merge x', 'conflict'],
  [C + 'git switch -c x\necho b > a.txt\ngit commit -am b\ngit switch main\necho c > a.txt\ngit commit -am c\ngit merge x\ngit commit -m fin', 'conflict'],
  [C + 'git push', 'no-remote'],
  [C + 'git push origin main', 'no-remote'],
  [C + 'git remote add origin https://github.com/boomy/nada.git\ngit push origin main', 'repo-not-found'],
  [C + 'git remote add origin x\ngit remote add origin y', 'remote-exists'],
  [C + 'git branch -d main', 'delete-current'],
  ['rm -r ..', 'denied'],
  [R + 'echo x > .git/HEAD', 'denied'],
  [C + 'git reset --hard', 'unsupported'],
];

describe('friendly errors with the real shell and Git', () => {
  for (const [code, kind] of SNIPPETS) {
    it(`${JSON.stringify(code.split('\n').at(-1))} -> ${kind}`, async () => {
      const r = await runScript(code);
      expect(r.error, code).toBeDefined();
      expect(friendly(r.error!).kind, r.error!.message).toBe(kind);
    });
  }
  it('unmerged: committing in the middle of a conflict is refused', async () => {
    const r = await runScript(C + 'git switch -c x\necho b > a.txt\ngit commit -am b\ngit switch main\necho c > a.txt\ngit commit -am c\ngit merge x\ngit commit -m fin');
    expect(r.errors.map((e) => friendly(e).kind)).toEqual(['conflict', 'unmerged']);
  });
  it('push rejected when GitHub has work you do not', async () => {
    const r = await runScript('git clone https://github.com/boomy/web.git\ncd web\necho b > b.txt\ngit add .\ngit commit -m b\ngit push', async (sh) => {
      await sh.hubRepo('web', { 'a.txt': 'a\n' });
    });
    expect(r.error).toBeUndefined();
    const r2 = await runScript(C + 'git remote add origin https://github.com/boomy/web.git\ngit push origin main', async (sh) => { await sh.hubRepo('web', { 'a.txt': 'a\n' }); });
    expect(friendly(r2.error!).kind).toBe('rejected');
  });
  it('pull brings GitHub commits in', async () => {
    const r = await runScript(R + 'git remote add origin https://github.com/boomy/web.git\ngit pull origin main\ncat a.txt', async (sh) => { await sh.hubRepo('web', { 'a.txt': 'hola\n' }); });
    expect(r.error, JSON.stringify(r.error)).toBeUndefined();
    expect(r.logs.at(-1)?.text).toBe('hola');
  });
  it('every rule has Spanish text, and placeholders get filled', async () => {
    for (const r of RULES) expect(ES_ERRORS[r.kind], r.kind).toBeTruthy();
    const f = friendly((await runScript('git comit')).error!);
    expect(f.hint).toContain('commit');
    expect(f.title).not.toMatch(/\{\w+\}/);
  });
  it('unknown errors fall back gracefully', () => {
    expect(friendly({ name: 'Git', message: 'algo rarísimo' }).kind).toBe('unknown');
  });
});

describe('shell basics', () => {
  it('tokenizes quotes, redirects and comments', () => {
    expect(tokenize('echo "hola mundo" >> a.txt # nota')).toEqual(['echo', 'hola mundo', '>>', 'a.txt']);
    expect(tokenize("git commit -m 'uno dos'")).toEqual(['git', 'commit', '-m', 'uno dos']);
  });
  it('stays inside home and keeps .git private', async () => {
    const r = await runScript('cd /\ncd ../..\npwd');
    expect(r.errors.length).toBeGreaterThan(0);
    expect(r.state.cwd).toBe('');
  });
  it('limits the number of commands', async () => {
    const r = await runScript(Array(200).fill('pwd').join('\n'));
    expect(r.error?.message).toMatch(/too many commands/);
  });
  it('runs && chains and ls', async () => {
    const r = await runScript('mkdir a && cd a && touch x.txt && ls');
    expect(r.error).toBeUndefined();
    expect(r.logs.at(-1)?.text).toBe('x.txt');
  });
});
