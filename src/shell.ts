// The Kodeboom terminal: a small bash-like shell plus real Git (isomorphic-git)
// on an in-memory file system. The learner's "code" is a script: one command per line.
import { Buffer } from 'buffer';
if (!(globalThis as { Buffer?: unknown }).Buffer) (globalThis as { Buffer?: unknown }).Buffer = Buffer;
import git from 'isomorphic-git';
import { Vfs, norm } from './vfs';

export const HOME = '/home/boomy';
const HUB = '/srv/github';
const AUTHOR = { name: 'Boomy', email: 'boomy@kodeboom.dev' };
const MAX_LINES = 120;
const MAX_OUT = 400;

export type LogLine = { level: 'cmd' | 'log' | 'error'; text: string };
export interface ShErr { name: 'Shell' | 'Git'; message: string; line: number }
export interface Commit { oid: string; msg: string; parents: number; files: Record<string, string> }
export interface RepoState {
  dir: string; // relative to HOME
  branch: string | null;
  branches: string[];
  commits: Commit[]; // HEAD history, newest first
  staged: string[];
  modified: string[];
  untracked: string[];
  conflicts: string[];
  merging: boolean;
  remote: string | null;
  remoteBranches: Record<string, string>; // branch -> oid on "GitHub"
  remoteCommits: number;
  tips: Record<string, { msg: string; files: string[] }>; // last commit of every branch
}
export interface State { cwd: string; files: Record<string, string>; dirs: string[]; repo: RepoState | null }
export interface RunResult { logs: LogLine[]; error?: ShErr; errors: ShErr[]; state: State; cmds: number }
export interface Setup { (sh: Shell): Promise<void> }

class Fail extends Error {
  constructor(public kind: 'Shell' | 'Git', msg: string) { super(msg); }
}
const fail = (m: string): never => { throw new Fail('Shell', m); };
const gfail = (m: string): never => { throw new Fail('Git', m); };

// ---- tokenizer: quotes, > and >>, ignores comments ----
export function tokenize(line: string): string[] {
  const out: string[] = []; let cur = ''; let q: string | null = null; let had = false;
  for (let i = 0; i < line.length; i++) {
    const c = line[i];
    if (q) { if (c === q) q = null; else if (c === '\\' && q === '"' && i + 1 < line.length && '"\\$'.includes(line[i + 1])) cur += line[++i]; else cur += c; continue; }
    if (c === '"' || c === "'") { q = c; had = true; continue; }
    if (c === '#' && !cur && !had) break;
    if (c === ' ' || c === '\t') { if (cur || had) out.push(cur); cur = ''; had = false; continue; }
    if (c === '>') { if (cur || had) out.push(cur); cur = ''; had = false; if (line[i + 1] === '>') { out.push('>>'); i++; } else out.push('>'); continue; }
    cur += c;
  }
  if (q) throw new Fail('Shell', 'bash: unexpected EOF while looking for matching `' + q + "'");
  if (cur || had) out.push(cur);
  return out;
}

const GIT_CMDS = ['init', 'status', 'add', 'commit', 'log', 'branch', 'switch', 'checkout', 'merge', 'diff', 'restore', 'rm', 'remote', 'push', 'clone', 'pull', 'config', 'help', 'version', 'reset', 'show'];
function closest(w: string, list: string[]): string | null {
  const d = (a: string, b: string) => {
    const m = Array.from({ length: a.length + 1 }, (_, i) => [i, ...Array(b.length).fill(0)]);
    for (let j = 1; j <= b.length; j++) m[0][j] = j;
    for (let i = 1; i <= a.length; i++) for (let j = 1; j <= b.length; j++) m[i][j] = Math.min(m[i - 1][j] + 1, m[i][j - 1] + 1, m[i - 1][j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
    return m[a.length][b.length];
  };
  let best: string | null = null; let bd = 3;
  for (const c of list) { const x = d(w, c); if (x < bd) { bd = x; best = c; } }
  return best;
}

export class Shell {
  fs = new Vfs();
  cwd = HOME;
  logs: LogLine[] = [];
  private outCount = 0;
  constructor() { this.fs.mkdirp(HOME); this.fs.mkdirp(HUB); }

  out(text: string, level: 'log' | 'error' = 'log') {
    for (const t of text.split('\n')) { if (++this.outCount > MAX_OUT) return; this.logs.push({ level, text: t }); }
  }
  abs(p: string) { if (p === '~') return HOME; if (p.startsWith('~/')) p = HOME + p.slice(1); return norm(p.startsWith('/') ? p : this.cwd + '/' + p); }
  rel(p: string) { return p === HOME ? '~' : p.startsWith(HOME + '/') ? '~' + p.slice(HOME.length) : p; }
  private gitInternal(p: string) { return /(^|\/)\.git(\/|$)/.test(p); }

  // ---- helpers for level setups ----
  write(p: string, s: string) { const a = norm(p.startsWith('/') ? p : `${HOME}/${p}`); /* always from ~ */ this.fs.mkdirp(a.replace(/\/[^/]*$/, '') || '/'); this.fs.writeText(a, s); }
  async exec(script: string) { for (const l of script.split('\n')) if (l.trim()) await this.line(l, 0, true); this.logs = []; this.outCount = 0; }
  async hubRepo(name: string, files?: Record<string, string>) {
    const dir = `${HUB}/${name}`; this.fs.mkdirp(dir);
    await git.init({ fs: this.fs, dir, defaultBranch: 'main' });
    if (files) {
      for (const [k, v] of Object.entries(files)) { this.fs.mkdirp(`${dir}/${k}`.replace(/\/[^/]*$/, '')); this.fs.writeText(`${dir}/${k}`, v); await git.add({ fs: this.fs, dir, filepath: k }); }
      await git.commit({ fs: this.fs, dir, message: 'Initial commit', author: { name: 'Slime', email: 'slime@kodeboom.dev' } });
    }
  }

  // ---- run one line ----
  async line(raw: string, n: number, setup = false): Promise<void> {
    let l = raw.replace(/^\s*\$\s+/, '').trim();
    if (!l) return;
    const parts = l.split(/\s*&&\s*/);
    if (parts.length > 1) { for (const p of parts) await this.line(p, n, setup); return; }
    l = parts[0];
    let t = tokenize(l);
    if (!t.length) return;
    if (!setup) this.logs.push({ level: 'cmd', text: `${this.rel(this.cwd)}$ ${l}` });
    let redir: { op: string; file: string } | null = null;
    const ri = t.findIndex((x) => x === '>' || x === '>>');
    if (ri >= 0) {
      if (!t[ri + 1]) fail("bash: syntax error near unexpected token `newline'");
      redir = { op: t[ri], file: t[ri + 1] }; t = t.slice(0, ri);
    }
    const [cmd, ...args] = t;
    if (redir) {
      if (cmd !== 'echo' && cmd !== 'cat') fail(`bash: Kodeboom only supports > with echo and cat`);
      const text = cmd === 'echo' ? this.echoText(args) : args.map((a) => this.cat1(a)).join('');
      const p = this.abs(redir.file);
      if (this.gitInternal(p)) fail(`bash: ${redir.file}: Permission denied`);
      if (this.fs.isDir(p)) fail(`bash: ${redir.file}: Is a directory`);
      if (!this.fs.isDir(p.replace(/\/[^/]*$/, '') || '/')) fail(`bash: ${redir.file}: No such file or directory`);
      const prev = redir.op === '>>' && this.fs.exists(p) ? this.fs.readText(p) : '';
      if (prev.length + text.length > 20000) fail('bash: file too big for Kodeboom');
      this.fs.writeText(p, prev + text);
      return;
    }
    switch (cmd) {
      case 'pwd': this.out(this.cwd); return;
      case 'echo': this.out(this.echoText(args).replace(/\n$/, '')); return;
      case 'ls': return this.ls(args);
      case 'cd': return this.cd(args[0]);
      case 'mkdir': {
        const p = args.includes('-p'); const names = args.filter((a) => a !== '-p');
        if (!names.length) fail('mkdir: missing operand');
        for (const a of names) {
          const d = this.abs(a);
          if (this.gitInternal(d)) fail(`mkdir: cannot create directory '${a}': Permission denied`);
          if (p) { try { this.fs.mkdirp(d); } catch { fail(`mkdir: cannot create directory '${a}': Not a directory`); } continue; }
          if (this.fs.exists(d)) fail(`mkdir: cannot create directory '${a}': File exists`);
          if (!this.fs.isDir(d.replace(/\/[^/]*$/, '') || '/')) fail(`mkdir: cannot create directory '${a}': No such file or directory`);
          this.fs.mkdir(d);
        }
        return;
      }
      case 'touch': {
        if (!args.length) fail('touch: missing file operand');
        for (const a of args) {
          const p = this.abs(a);
          if (this.gitInternal(p)) fail(`touch: cannot touch '${a}': Permission denied`);
          if (this.fs.exists(p)) continue;
          if (!this.fs.isDir(p.replace(/\/[^/]*$/, '') || '/')) fail(`touch: cannot touch '${a}': No such file or directory`);
          this.fs.writeText(p, '');
        }
        return;
      }
      case 'cat': { if (!args.length) fail('cat: missing file operand'); this.out(args.map((a) => this.cat1(a)).join('').replace(/\n$/, '')); return; }
      case 'rm': return this.rm(args);
      case 'mv': return this.mv(args);
      case 'clear': this.logs = this.logs.filter(() => false); return;
      case 'help': this.out('pwd  ls  cd  mkdir  touch  echo  cat  rm  mv  clear  git'); return;
      case 'git': return this.git(args);
      case 'sudo': return fail('sudo: nice try 😏 there is no root here');
      default: {
        const g = cmd.toLowerCase();
        if (/^g[ti]{2}$|^gti$|^igt$/.test(g)) fail(`bash: ${cmd}: command not found`);
        fail(`bash: ${cmd}: command not found`);
      }
    }
  }

  private echoText(args: string[]) { const nl = args[0] === '-n'; return (nl ? args.slice(1) : args).join(' ') + (nl ? '' : '\n'); }
  private cat1(a: string) {
    const p = this.abs(a);
    if (!this.fs.exists(p)) fail(`cat: ${a}: No such file or directory`);
    if (this.fs.isDir(p)) fail(`cat: ${a}: Is a directory`);
    return this.fs.readText(p);
  }
  private ls(args: string[]) {
    const all = args.includes('-a') || args.includes('-la') || args.includes('-al');
    const targets = args.filter((a) => !a.startsWith('-'));
    for (const a of targets.length ? targets : ['.']) {
      const p = this.abs(a);
      if (!this.fs.exists(p)) fail(`ls: cannot access '${a}': No such file or directory`);
      if (!this.fs.isDir(p)) { this.out(a); continue; }
      const items = this.fs.list(p).filter((x) => all || !x.startsWith('.')).map((x) => (this.fs.isDir(`${p}/${x}`) ? x + '/' : x));
      if (items.length) this.out(items.join('  '));
    }
  }
  private cd(a?: string) {
    if (!a || a === '~') { this.cwd = HOME; return; }
    const p = this.abs(a);
    if (!this.fs.exists(p)) fail(`bash: cd: ${a}: No such file or directory`);
    if (!this.fs.isDir(p)) fail(`bash: cd: ${a}: Not a directory`);
    if (!p.startsWith(HOME)) fail(`bash: cd: ${a}: Permission denied`);
    this.cwd = p;
  }
  private rm(args: string[]) {
    const r = args.some((a) => /^-[a-z]*r/.test(a)); const names = args.filter((a) => !a.startsWith('-'));
    if (!names.length) fail('rm: missing operand');
    for (const a of names) {
      const p = this.abs(a);
      if (p === HOME || !p.startsWith(HOME + '/')) fail(`rm: refusing to remove '${a}' 😅`);
      if (!this.fs.exists(p)) fail(`rm: cannot remove '${a}': No such file or directory`);
      if (this.fs.isDir(p) && !r) fail(`rm: cannot remove '${a}': Is a directory`);
      if (this.gitInternal(p) && !/\/\.git$/.test(p)) fail(`rm: cannot remove '${a}': Permission denied`);
      this.fs.remove(p, true);
    }
  }
  private mv(args: string[]) {
    if (args.length !== 2) fail('mv: missing destination file operand');
    const [a, b] = args; const s = this.abs(a); let d = this.abs(b);
    if (!this.fs.exists(s)) fail(`mv: cannot stat '${a}': No such file or directory`);
    if (this.fs.isDir(d)) d = `${d}/${s.split('/').pop()}`;
    if (this.gitInternal(s) || this.gitInternal(d)) fail(`mv: Permission denied`);
    if (!this.fs.isDir(d.replace(/\/[^/]*$/, '') || '/')) fail(`mv: cannot move '${a}' to '${b}': No such file or directory`);
    this.fs.copyTree(s, d); this.fs.remove(s, true);
  }

  // ---- git ----
  root(from = this.cwd): string | null {
    let p = from;
    for (;;) { if (this.fs.isDir(`${p}/.git`)) return p; if (p === '/') return null; p = norm(p + '/..'); }
  }
  private need(): string { const r = this.root(); if (!r) gfail('fatal: not a git repository (or any of the parent directories): .git'); return r!; }
  private relTo(dir: string, a: string) { const p = this.abs(a); return p === dir ? '.' : p.startsWith(dir + '/') ? p.slice(dir.length + 1) : null; }
  private async head(dir: string): Promise<string | null> { try { return await git.resolveRef({ fs: this.fs, dir, ref: 'HEAD' }); } catch { return null; } }
  private async branchName(dir: string) { return (await git.currentBranch({ fs: this.fs, dir, fullname: false })) ?? null; }
  private short(oid: string) { return oid.slice(0, 7); }
  private conflicts(dir: string): string[] { const p = `${dir}/.git/KB_CONFLICTS`; return this.fs.exists(p) ? this.fs.readText(p).split('\n').filter(Boolean) : []; }
  private setConflicts(dir: string, c: string[]) { const p = `${dir}/.git/KB_CONFLICTS`; if (c.length) this.fs.writeText(p, c.join('\n')); else if (this.fs.exists(p)) this.fs.remove(p); }

  private async git(args: string[]) {
    const [sub, ...a] = args;
    if (!sub || sub === 'help' || sub === '--help') { this.out('usage: git <command>\n\n  init  status  add  commit  log  branch  switch  merge  diff  restore  remote  push  clone'); return; }
    if (sub === 'version' || sub === '--version') { this.out('git version 2.45.0 (isomorphic-git in your browser)'); return; }
    if (!GIT_CMDS.includes(sub)) {
      const c = closest(sub, GIT_CMDS);
      gfail(`git: '${sub}' is not a git command. See 'git --help'.${c ? `\n\nThe most similar command is\n\t${c}` : ''}`);
    }
    switch (sub) {
      case 'init': return this.gInit(a);
      case 'config': return this.gConfig(a);
      case 'clone': return this.gClone(a);
    }
    const dir = this.need();
    switch (sub) {
      case 'status': return this.gStatus(dir);
      case 'add': return this.gAdd(dir, a);
      case 'commit': return this.gCommit(dir, a);
      case 'log': return this.gLog(dir, a);
      case 'show': return this.gLog(dir, ['-n', '1']);
      case 'branch': return this.gBranch(dir, a);
      case 'switch': return this.gSwitch(dir, a, 'switch');
      case 'checkout': return this.gSwitch(dir, a, 'checkout');
      case 'merge': return this.gMerge(dir, a);
      case 'diff': return this.gDiff(dir, a);
      case 'restore': return this.gRestore(dir, a);
      case 'rm': return this.gRm(dir, a);
      case 'remote': return this.gRemote(dir, a);
      case 'push': return this.gPush(dir, a);
      case 'pull': return this.gPull(dir, a);
      case 'reset': gfail("Kodeboom: 'git reset' can eat your work, so it's not in this course yet. Use git restore.");
    }
  }

  private async gInit(a: string[]) {
    const target = a.find((x) => !x.startsWith('-'));
    const dir = target ? this.abs(target) : this.cwd;
    if (target && !this.fs.exists(dir)) this.fs.mkdirp(dir);
    const again = this.fs.isDir(`${dir}/.git`);
    if (!again) await git.init({ fs: this.fs, dir, defaultBranch: 'main' });
    this.out(`${again ? 'Reinitialized existing' : 'Initialized empty'} Git repository in ${dir}/.git/`);
    const up = this.root(norm(dir + '/..'));
    if (!again && up) this.out(`hint: careful, this is a repo inside another repo (${this.rel(up)})`, 'log');
  }
  private gConfig(a: string[]) {
    const k = a.filter((x) => !x.startsWith('--'));
    if (k.length >= 2) return; // accepted, Boomy is already configured
    if (k[0] === 'user.name') this.out(AUTHOR.name); else if (k[0] === 'user.email') this.out(AUTHOR.email);
  }

  private async matrix(dir: string) { return git.statusMatrix({ fs: this.fs, dir }); }
  private async gStatus(dir: string) {
    const br = await this.branchName(dir); const head = await this.head(dir);
    const m = await this.matrix(dir); const conf = this.conflicts(dir);
    const staged: string[] = []; const mod: string[] = []; const un: string[] = [];
    for (const [f, h, w, s] of m) {
      if (conf.includes(f)) continue;
      if (h === 0 && w === 2 && s === 0) { un.push(f); continue; }
      if (h !== s || (h === 0 && s !== 0)) {
        if (s === 0 && h === 1) staged.push(`deleted:    ${f}`);
        else if (h === 0) staged.push(`new file:   ${f}`);
        else if (s !== 1) staged.push(`modified:   ${f}`);
      }
      if (w !== s && !(s === 0 && w === 0)) { if (w === 0) mod.push(`deleted:    ${f}`); else if (s !== 0 || h === 1) mod.push(`modified:   ${f}`); }
    }
    const o: string[] = [br ? `On branch ${br}` : 'HEAD detached'];
    if (!head) o.push('', 'No commits yet');
    if (this.fs.exists(`${dir}/.git/MERGE_HEAD`)) o.push(conf.length ? 'You have unmerged paths.\n  (fix conflicts and run "git commit")' : 'All conflicts fixed but you are still merging.\n  (use "git commit" to conclude merge)');
    if (staged.length) o.push('', 'Changes to be committed:', ...staged.map((x) => '\t' + x));
    if (conf.length) o.push('', 'Unmerged paths:', '  (use "git add <file>..." to mark resolution)', ...conf.map((x) => `\tboth modified:   ${x}`));
    if (mod.length) o.push('', 'Changes not staged for commit:', '  (use "git add <file>..." to update what will be committed)', '  (use "git restore <file>..." to discard changes in working directory)', ...mod.map((x) => '\t' + x));
    if (un.length) o.push('', 'Untracked files:', '  (use "git add <file>..." to include in what will be committed)', ...un.map((x) => '\t' + x));
    if (!staged.length && !mod.length && !un.length && !conf.length) o.push(head ? 'nothing to commit, working tree clean' : 'nothing to commit (create/copy files and use "git add" to track)');
    else if (!staged.length && !conf.length) o.push('', head ? 'no changes added to commit (use "git add" and/or "git commit -a")' : 'nothing added to commit but untracked files present (use "git add" to track)');
    this.out(o.join('\n'));
  }
  private async gAdd(dir: string, a: string[]) {
    const paths = a.filter((x) => !x.startsWith('-'));
    const all = a.includes('-A') || a.includes('--all');
    if (!paths.length && !all) { this.out('Nothing specified, nothing added.\nhint: Maybe you wanted to say \'git add .\'?'); return; }
    const m = await this.matrix(dir);
    const pick = (rel: string) => m.filter(([f]) => rel === '.' || f === rel || f.startsWith(rel + '/'));
    const sel = all ? m : [];
    for (const p of paths) {
      const rel = this.relTo(dir, p);
      if (rel === null) gfail(`fatal: ${p}: '${p}' is outside repository at '${dir}'`);
      const hit = pick(rel!);
      if (!hit.length) gfail(`fatal: pathspec '${p}' did not match any files`);
      sel.push(...hit);
    }
    const conf = this.conflicts(dir);
    for (const [f, , w] of sel) {
      if (w === 0) await git.remove({ fs: this.fs, dir, filepath: f });
      else await git.add({ fs: this.fs, dir, filepath: f });
    }
    this.setConflicts(dir, conf.filter((c) => !sel.some(([f]) => f === c)));
  }
  private async gCommit(dir: string, a: string[]) {
    let msg: string | null = null;
    for (let i = 0; i < a.length; i++) {
      if (a[i] === '-m' || a[i] === '-am') { msg = a[i + 1] ?? null; if (a[i] === '-am') await this.gAddTracked(dir); i++; }
      else if (a[i] === '-a') await this.gAddTracked(dir);
      else if (a[i].startsWith('-m')) msg = a[i].slice(2);
    }
    if (msg === null) gfail('error: Kodeboom has no text editor, so use: git commit -m "your message"\nAborting commit due to empty commit message.');
    if (!msg!.trim()) gfail('Aborting commit due to empty commit message.');
    if (this.conflicts(dir).length) gfail('error: Committing is not possible because you have unmerged files.\nhint: Fix them up in the work tree, and then use \'git add <file>\'\nhint: as appropriate to mark resolution and make a commit.\nfatal: Exiting because of an unresolved conflict.');
    const head = await this.head(dir); const m = await this.matrix(dir);
    const mergeHead = this.fs.exists(`${dir}/.git/MERGE_HEAD`) ? this.fs.readText(`${dir}/.git/MERGE_HEAD`).trim() : null;
    const changed = m.filter(([, h, , s]) => h !== s);
    if (!changed.length && !mergeHead) {
      const dirty = m.some(([, h, w]) => h !== w);
      this.out(`On branch ${await this.branchName(dir)}`);
      gfail(dirty ? 'no changes added to commit (use "git add" and/or "git commit -a")' : head ? 'nothing to commit, working tree clean' : 'nothing to commit (create/copy files and use "git add" to track)');
    }
    const parent = head ? (mergeHead ? [head, mergeHead] : [head]) : [];
    const oid = await git.commit({ fs: this.fs, dir, message: msg!, author: AUTHOR, parent });
    if (mergeHead) this.fs.remove(`${dir}/.git/MERGE_HEAD`);
    const br = await this.branchName(dir);
    this.out(`[${br}${head ? '' : ' (root-commit)'} ${this.short(oid)}] ${msg}\n ${changed.length || 0} file${changed.length === 1 ? '' : 's'} changed`);
  }
  private async gAddTracked(dir: string) {
    for (const [f, h, w] of await this.matrix(dir)) if (h === 1 && w === 0) await git.remove({ fs: this.fs, dir, filepath: f }); else if (h === 1 && w === 2) await git.add({ fs: this.fs, dir, filepath: f });
  }
  private async gLog(dir: string, a: string[]) {
    const br = await this.branchName(dir);
    if (!(await this.head(dir))) gfail(`fatal: your current branch '${br}' does not have any commits yet`);
    const ni = a.indexOf('-n'); const depth = ni >= 0 ? Number(a[ni + 1]) || 1 : 30;
    const log = await git.log({ fs: this.fs, dir, depth });
    const one = a.includes('--oneline');
    this.out(log.map((c, i) => (one ? `${this.short(c.oid)} ${i === 0 ? `(HEAD -> ${br}) ` : ''}${c.commit.message.trim()}` : `commit ${c.oid}${i === 0 ? ` (HEAD -> ${br})` : ''}\nAuthor: ${c.commit.author.name} <${c.commit.author.email}>\n\n    ${c.commit.message.trim()}\n`)).join('\n'));
  }
  private async gBranch(dir: string, a: string[]) {
    const del = a.find((x) => x === '-d' || x === '-D');
    const names = a.filter((x) => !x.startsWith('-'));
    const cur = await this.branchName(dir);
    if (del) {
      const n = names[0] ?? gfail('fatal: branch name required');
      const list = await git.listBranches({ fs: this.fs, dir });
      if (!list.includes(n)) gfail(`error: branch '${n}' not found.`);
      if (n === cur) gfail(`error: cannot delete branch '${n}' used by worktree at '${dir}'`);
      await git.deleteBranch({ fs: this.fs, dir, ref: n });
      this.out(`Deleted branch ${n}.`);
      return;
    }
    if (!names.length) {
      const list = await git.listBranches({ fs: this.fs, dir });
      this.out(list.map((b) => (b === cur ? `* ${b}` : `  ${b}`)).join('\n'));
      return;
    }
    if (!(await this.head(dir))) gfail(`fatal: not a valid object name: '${cur}'`);
    await this.mkBranch(dir, names[0]);
  }
  private async mkBranch(dir: string, name: string, checkout = false) {
    if (!/^[\w./-]+$/.test(name) || name.startsWith('-') || name.includes('..') || name.endsWith('/') || name.endsWith('.lock')) gfail(`fatal: '${name}' is not a valid branch name`);
    const list = await git.listBranches({ fs: this.fs, dir });
    if (list.includes(name)) gfail(`fatal: a branch named '${name}' already exists`);
    await git.branch({ fs: this.fs, dir, ref: name, checkout });
  }
  private async gSwitch(dir: string, a: string[], how: 'switch' | 'checkout') {
    if (how === 'checkout' && a[0] === '--') return this.gRestore(dir, a.slice(1));
    const create = a.find((x) => x === '-c' || x === '-b');
    const names = a.filter((x) => !x.startsWith('-'));
    const n = names[0] ?? gfail(how === 'switch' ? 'fatal: missing branch or commit argument' : 'fatal: you must specify path(s) to restore');
    if (create) {
      if (!(await this.head(dir))) gfail(`fatal: You are on a branch yet to be born`);
      await this.mkBranch(dir, n!);
      await this.co(dir, n!);
      this.out(`Switched to a new branch '${n}'`);
      return;
    }
    const list = await git.listBranches({ fs: this.fs, dir });
    if (!list.includes(n!)) {
      if (how === 'checkout') {
        const rel = this.relTo(dir, n!);
        const m = rel ? (await this.matrix(dir)).find(([f]) => f === rel) : null;
        if (m) return this.gRestore(dir, [n!]);
        gfail(`error: pathspec '${n}' did not match any file(s) known to git`);
      }
      gfail(`fatal: invalid reference: ${n}`);
    }
    if (n === (await this.branchName(dir))) { this.out(`Already on '${n}'`); return; }
    await this.co(dir, n!);
    this.out(`Switched to branch '${n}'`);
  }
  private async co(dir: string, ref: string) {
    if (this.conflicts(dir).length || this.fs.exists(`${dir}/.git/MERGE_HEAD`)) gfail('error: you need to resolve your current index first');
    try { await git.checkout({ fs: this.fs, dir, ref }); }
    catch (e) {
      const d = (e as { data?: { filepaths?: string[] } }).data?.filepaths;
      if ((e as Error).name === 'CheckoutConflictError') gfail(`error: Your local changes to the following files would be overwritten by checkout:\n${(d ?? []).map((f) => '\t' + f).join('\n')}\nPlease commit your changes or stash them before you switch branches.\nAborting`);
      throw e;
    }
  }
  private async gMerge(dir: string, a: string[]) {
    const n = a.find((x) => !x.startsWith('-')) ?? gfail('fatal: No remote for the current branch.');
    if (a.includes('--abort')) {
      if (!this.fs.exists(`${dir}/.git/MERGE_HEAD`)) gfail('fatal: There is no merge to abort (MERGE_HEAD missing).');
      return;
    }
    if (this.fs.exists(`${dir}/.git/MERGE_HEAD`)) gfail('fatal: You have not concluded your merge (MERGE_HEAD exists).\nPlease, commit your changes before you merge.');
    const ours = await this.branchName(dir);
    let theirs: string;
    try { theirs = await git.resolveRef({ fs: this.fs, dir, ref: n! }); } catch { gfail(`merge: ${n} - not something we can merge`); return; }
    const m = await this.matrix(dir);
    const dirty = m.filter(([, h, w, s]) => h === 1 && (w !== 1 || s !== 1)).map(([f]) => f);
    if (dirty.length) gfail(`error: Your local changes to the following files would be overwritten by merge:\n${dirty.map((f) => '\t' + f).join('\n')}\nPlease commit your changes or stash them before you merge.\nAborting`);
    const before = await this.head(dir);
    try {
      const r = await git.merge({ fs: this.fs, dir, ours: ours!, theirs: n!, author: AUTHOR, message: `Merge branch '${n}'`, abortOnConflict: false });
      if (r.alreadyMerged) { this.out('Already up to date.'); return; }
      await git.checkout({ fs: this.fs, dir, ref: ours!, force: true });
      this.out(r.fastForward ? `Updating ${this.short(before ?? '')}..${this.short(r.oid ?? '')}\nFast-forward` : `Merge made by the 'ort' strategy.`);
    } catch (e) {
      if ((e as Error).name !== 'MergeConflictError') throw e;
      const files: string[] = (e as { data?: { filepaths?: string[] } }).data?.filepaths ?? [];
      this.fs.writeText(`${dir}/.git/MERGE_HEAD`, theirs + '\n');
      this.setConflicts(dir, files);
      gfail(files.map((f) => `Auto-merging ${f}\nCONFLICT (content): Merge conflict in ${f}`).join('\n') + '\nAutomatic merge failed; fix conflicts and then commit the result.');
    }
  }
  private async gDiff(dir: string, a: string[]) {
    const staged = a.includes('--staged') || a.includes('--cached');
    const m = await this.matrix(dir);
    const head = await this.head(dir);
    const o: string[] = [];
    for (const [f, h, w, s] of m) {
      const changed = staged ? h !== s : (w !== s && !(h === 0 && s === 0));
      if (!changed) continue;
      const read = async (which: 'head' | 'index' | 'work') => {
        try {
          if (which === 'work') return this.fs.readText(`${dir}/${f}`);
          if (which === 'head') { if (!head) return ''; const { blob } = await git.readBlob({ fs: this.fs, dir, oid: head, filepath: f }); return new TextDecoder().decode(blob); }
          const idx = await git.walk({ fs: this.fs, dir, trees: [git.STAGE()], map: async (p, [e]) => (p === f && e ? e.oid() : undefined) });
          const oid = (idx as (string | undefined)[]).find(Boolean);
          if (!oid) return '';
          const { blob } = await git.readBlob({ fs: this.fs, dir, oid }); return new TextDecoder().decode(blob);
        } catch { return ''; }
      };
      const A = await read(staged ? 'head' : 'index'); const B = await read(staged ? 'index' : 'work');
      o.push(`diff --git a/${f} b/${f}`, `--- a/${f}`, `+++ b/${f}`, ...lineDiff(A, B));
    }
    if (o.length) this.out(o.join('\n'));
  }
  private async gRestore(dir: string, a: string[]) {
    const staged = a.includes('--staged') || a.includes('-S');
    const paths = a.filter((x) => !x.startsWith('-'));
    if (!paths.length) gfail('fatal: you must specify path(s) to restore');
    const m = await this.matrix(dir);
    for (const p of paths) {
      const rel = this.relTo(dir, p);
      const hit = rel === null ? [] : m.filter(([f]) => rel === '.' || f === rel || f.startsWith(rel + '/'));
      if (!hit.length) gfail(`error: pathspec '${p}' did not match any file(s) known to git`);
      for (const [f, h] of hit) {
        if (staged) await git.resetIndex({ fs: this.fs, dir, filepath: f });
        else if (h === 1) await git.checkout({ fs: this.fs, dir, filepaths: [f], force: true });
        else if (!staged && h === 0) { const s = m.find(([x]) => x === f)?.[3]; if (!s) gfail(`error: pathspec '${p}' did not match any file(s) known to git`); }
      }
    }
  }
  private async gRm(dir: string, a: string[]) {
    const paths = a.filter((x) => !x.startsWith('-'));
    for (const p of paths) {
      const rel = this.relTo(dir, p);
      const m = await this.matrix(dir);
      if (!rel || !m.some(([f, h, , s]) => f === rel && (h || s))) gfail(`fatal: pathspec '${p}' did not match any files`);
      await git.remove({ fs: this.fs, dir, filepath: rel! });
      if (this.fs.exists(`${dir}/${rel}`)) this.fs.remove(`${dir}/${rel}`, true);
      this.out(`rm '${rel}'`);
    }
  }
  private async gRemote(dir: string, a: string[]) {
    if (a[0] === 'add') {
      const [name, url] = [a[1], a[2]];
      if (!name || !url) gfail('usage: git remote add <name> <url>');
      if ((await git.listRemotes({ fs: this.fs, dir })).some((r) => r.remote === name)) gfail(`error: remote ${name} already exists.`);
      await git.addRemote({ fs: this.fs, dir, remote: name, url });
      return;
    }
    if (a[0] === 'remove' || a[0] === 'rm') { await git.deleteRemote({ fs: this.fs, dir, remote: a[1] }); return; }
    const rs = await git.listRemotes({ fs: this.fs, dir });
    this.out(rs.map((r) => (a.includes('-v') ? `${r.remote}\t${r.url} (fetch)\n${r.remote}\t${r.url} (push)` : r.remote)).join('\n'));
  }
  hubDir(url: string): string | null {
    const m = /^(?:https:\/\/github\.com\/|git@github\.com:)boomy\/([\w.-]+?)(?:\.git)?\/?$/.exec(url);
    return m ? `${HUB}/${m[1]}` : null;
  }
  private async remoteOf(dir: string, name: string) {
    const r = (await git.listRemotes({ fs: this.fs, dir })).find((x) => x.remote === name);
    if (!r) gfail(`fatal: '${name}' does not appear to be a git repository\nfatal: Could not read from remote repository.\n\nPlease make sure you have the correct access rights\nand the repository exists.`);
    const hub = this.hubDir(r!.url);
    if (!hub || !this.fs.isDir(`${hub}/.git`)) gfail(`remote: Repository not found.\nfatal: repository '${r!.url}' not found`);
    return { url: r!.url, hub: hub! };
  }
  private async gPush(dir: string, a: string[]) {
    const pos = a.filter((x) => !x.startsWith('-'));
    const remotes = await git.listRemotes({ fs: this.fs, dir });
    if (!pos.length && !remotes.length) gfail('fatal: No configured push destination.\nEither specify the URL from the command-line or configure a remote repository using\n\n    git remote add <name> <url>\n\nand then push using the remote name\n\n    git push <name>');
    const name = pos[0] ?? 'origin';
    const br = pos[1] ?? (await this.branchName(dir))!;
    const { url, hub } = await this.remoteOf(dir, name);
    let oid: string;
    try { oid = await git.resolveRef({ fs: this.fs, dir, ref: `refs/heads/${br}` }); } catch { gfail(`error: src refspec ${br} does not match any\nerror: failed to push some refs to '${url}'`); return; }
    let theirs: string | null = null;
    try { theirs = await git.resolveRef({ fs: this.fs, dir: hub, ref: `refs/heads/${br}` }); } catch { /* new branch */ }
    if (theirs && theirs !== oid && !(await this.hasObject(dir, theirs) && await git.isDescendent({ fs: this.fs, dir, oid, ancestor: theirs, depth: -1 }))) {
      gfail(`To ${url}\n ! [rejected]        ${br} -> ${br} (fetch first)\nerror: failed to push some refs to '${url}'\nhint: Updates were rejected because the remote contains work that you do not\nhint: have locally. Integrate the remote changes (e.g. 'git pull') before pushing again.`);
    }
    if (theirs === oid) { this.out('Everything up-to-date'); return; }
    this.fs.copyTree(`${dir}/.git/objects`, `${hub}/.git/objects`);
    await git.writeRef({ fs: this.fs, dir: hub, ref: `refs/heads/${br}`, value: oid, force: true });
    await git.writeRef({ fs: this.fs, dir, ref: `refs/remotes/${name}/${br}`, value: oid, force: true });
    this.out(`To ${url}\n ${theirs ? `${this.short(theirs)}..${this.short(oid)}  ${br} -> ${br}` : `* [new branch]      ${br} -> ${br}`}`);
    if (a.includes('-u') || a.includes('--set-upstream')) this.out(`branch '${br}' set up to track '${name}/${br}'.`);
  }
  private async hasObject(dir: string, oid: string) { try { await git.readObject({ fs: this.fs, dir, oid }); return true; } catch { return false; } }
  private async gPull(dir: string, a: string[]) {
    const pos = a.filter((x) => !x.startsWith('-'));
    const name = pos[0] ?? 'origin'; const br = pos[1] ?? (await this.branchName(dir))!;
    const { hub } = await this.remoteOf(dir, name);
    let theirs: string;
    try { theirs = await git.resolveRef({ fs: this.fs, dir: hub, ref: `refs/heads/${br}` }); } catch { gfail(`fatal: couldn't find remote ref ${br}`); return; }
    this.fs.copyTree(`${hub}/.git/objects`, `${dir}/.git/objects`);
    await git.writeRef({ fs: this.fs, dir, ref: `refs/remotes/${name}/${br}`, value: theirs, force: true });
    if (!(await this.head(dir))) {
      await git.writeRef({ fs: this.fs, dir, ref: `refs/heads/${br}`, value: theirs, force: true });
      await this.co(dir, br);
      return;
    }
    return this.gMerge(dir, [`${name}/${br}`]);
  }
  private async gClone(a: string[]) {
    const pos = a.filter((x) => !x.startsWith('-'));
    const url = pos[0] ?? gfail('fatal: You must specify a repository to clone.');
    const hub = this.hubDir(url!);
    if (!hub || !this.fs.isDir(`${hub}/.git`)) gfail(`Cloning into '${(url!.split('/').pop() ?? '').replace(/\.git$/, '')}'...\nremote: Repository not found.\nfatal: repository '${url}' not found`);
    const name = pos[1] ?? hub!.split('/').pop()!;
    const dir = this.abs(name);
    if (this.fs.exists(dir) && this.fs.list(dir).length) gfail(`fatal: destination path '${name}' already exists and is not an empty directory.`);
    this.fs.mkdirp(dir);
    this.out(`Cloning into '${name}'...`);
    this.fs.copyTree(`${hub}/.git`, `${dir}/.git`);
    await git.setConfig({ fs: this.fs, dir, path: 'remote.origin.url', value: url! });
    await git.setConfig({ fs: this.fs, dir, path: 'remote.origin.fetch', value: '+refs/heads/*:refs/remotes/origin/*' });
    const oid = await this.head(dir);
    if (oid) { await git.writeRef({ fs: this.fs, dir, ref: 'refs/remotes/origin/main', value: oid, force: true }); await git.checkout({ fs: this.fs, dir, ref: 'main', force: true }); }
    else this.out('warning: You appear to have cloned an empty repository.');
  }

  // ---- snapshot for checks ----
  async snapshot(): Promise<State> {
    const files: Record<string, string> = {}; const dirs: string[] = [];
    for (const [k, n] of this.fs.nodes) {
      if (!k.startsWith(HOME + '/') || this.gitInternal(k)) continue;
      const r = k.slice(HOME.length + 1);
      if (n.t === 'd') dirs.push(r); else files[r] = this.fs.readText(k);
    }
    let rdir = this.root();
    if (!rdir) { for (const k of this.fs.nodes.keys()) if (k.startsWith(HOME + '/') && k.endsWith('/.git') && !this.gitInternal(k.slice(0, -5))) { rdir = k.slice(0, -5); break; } }
    return { cwd: this.cwd === HOME ? '' : this.cwd.slice(HOME.length + 1), files, dirs: dirs.sort(), repo: rdir ? await this.repoState(rdir) : null };
  }
  private async tips(dir: string) {
    const out: Record<string, { msg: string; files: string[] }> = {};
    for (const b of await git.listBranches({ fs: this.fs, dir })) {
      try {
        const [c] = await git.log({ fs: this.fs, dir, ref: b, depth: 1 });
        const files = await git.listFiles({ fs: this.fs, dir, ref: b });
        out[b] = { msg: c.commit.message.trim(), files };
      } catch { /* empty branch */ }
    }
    return out;
  }
  private async repoState(dir: string): Promise<RepoState> {
    const fs = this.fs;
    const commits: Commit[] = [];
    try {
      for (const c of await git.log({ fs, dir, depth: 50 })) {
        const fl: Record<string, string> = {};
        await git.walk({ fs, dir, trees: [git.TREE({ ref: c.oid })], map: async (p, [e]) => { if (e && (await e.type()) === 'blob') fl[p] = new TextDecoder().decode((await e.content()) ?? new Uint8Array()); return true; } });
        commits.push({ oid: c.oid, msg: c.commit.message.trim(), parents: c.commit.parent.length, files: fl });
      }
    } catch { /* no commits */ }
    const m = await git.statusMatrix({ fs, dir });
    const conf = this.conflicts(dir);
    const remotes = await git.listRemotes({ fs, dir });
    const origin = remotes.find((r) => r.remote === 'origin') ?? remotes[0];
    const remoteBranches: Record<string, string> = {}; let remoteCommits = 0;
    const hub = origin ? this.hubDir(origin.url) : null;
    if (hub && fs.isDir(`${hub}/.git`)) {
      for (const b of await git.listBranches({ fs, dir: hub })) remoteBranches[b] = await git.resolveRef({ fs, dir: hub, ref: b });
      try { remoteCommits = (await git.log({ fs, dir: hub, ref: 'main', depth: 50 })).length; } catch { /* empty */ }
    }
    return {
      dir: dir === HOME ? '' : dir.slice(HOME.length + 1),
      branch: (await git.currentBranch({ fs, dir, fullname: false })) ?? null,
      branches: await git.listBranches({ fs, dir }),
      commits,
      staged: m.filter(([f, h, , s]) => !conf.includes(f) && (h !== s)).map(([f]) => f),
      modified: m.filter(([f, h, w, s]) => !conf.includes(f) && w !== s && !(h === 0 && w === 2 && s === 0)).map(([f]) => f),
      untracked: m.filter(([, h, w, s]) => h === 0 && w === 2 && s === 0).map(([f]) => f),
      conflicts: conf,
      merging: fs.exists(`${dir}/.git/MERGE_HEAD`),
      remote: origin?.url ?? null,
      remoteBranches, remoteCommits, tips: await this.tips(dir),
    };
  }
}

// eslint-disable-next-line
function lineDiff(a: string, b: string): string[] {
  const A = a.split('\n'); const B = b.split('\n');
  if (A.at(-1) === '') A.pop(); if (B.at(-1) === '') B.pop();
  const n = A.length; const m = B.length;
  if (n * m > 40000) return [...A.map((x) => '-' + x), ...B.map((x) => '+' + x)];
  const L = Array.from({ length: n + 1 }, () => new Array<number>(m + 1).fill(0));
  for (let i = n - 1; i >= 0; i--) for (let j = m - 1; j >= 0; j--) L[i][j] = A[i] === B[j] ? L[i + 1][j + 1] + 1 : Math.max(L[i + 1][j], L[i][j + 1]);
  const o: string[] = []; let i = 0; let j = 0;
  while (i < n && j < m) { if (A[i] === B[j]) { o.push(' ' + A[i]); i++; j++; } else if (L[i + 1][j] >= L[i][j + 1]) o.push('-' + A[i++]); else o.push('+' + B[j++]); }
  while (i < n) o.push('-' + A[i++]); while (j < m) o.push('+' + B[j++]);
  return o;
}

// ---- run a whole script ----
export async function runScript(code: string, setup?: Setup): Promise<RunResult> {
  const sh = new Shell();
  if (setup) await setup(sh);
  sh.logs = [];
  const errors: ShErr[] = [];
  const lines = code.split('\n');
  let cmds = 0;
  if (code.length > 20000) errors.push({ name: 'Shell', message: 'Kodeboom: script too long', line: 1 });
  else for (let i = 0; i < lines.length; i++) {
    if (!lines[i].trim() || /^\s*#/.test(lines[i])) continue;
    if (++cmds > MAX_LINES) { errors.push({ name: 'Shell', message: 'Kodeboom: too many commands', line: i + 1 }); break; }
    try { await sh.line(lines[i], i + 1); }
    catch (e) {
      const isF = e instanceof Fail;
      const msg = isF ? e.message : `Kodeboom crashed on this command: ${(e as Error).message ?? e}`;
      errors.push({ name: isF ? e.kind : 'Git', message: msg, line: i + 1 });
      sh.out(msg, 'error');
    }
  }
  return { logs: sh.logs, error: errors[0], errors, state: await sh.snapshot(), cmds };
}
