// A tiny in-memory file system with the promise API isomorphic-git needs.
// No disk, no network: every run starts from an empty tree.
type Node = { t: 'f'; d: Uint8Array; m: number } | { t: 'd'; m: number };

const err = (code: string, p: string) => Object.assign(new Error(`${code}: ${p}`), { code });
export const norm = (p: string): string => {
  const out: string[] = [];
  for (const s of p.split('/')) {
    if (!s || s === '.') continue;
    if (s === '..') out.pop(); else out.push(s);
  }
  return '/' + out.join('/');
};
const parent = (p: string) => norm(p + '/..');
const enc = new TextEncoder();
const dec = new TextDecoder();

export class Vfs {
  nodes = new Map<string, Node>([['/', { t: 'd', m: Date.now() }]]);
  files = 0;
  private tick = Date.now();
  private now() { return ++this.tick; }
  private need(p: string): Node { const n = this.nodes.get(norm(p)); if (!n) throw err('ENOENT', p); return n; }
  exists(p: string) { return this.nodes.has(norm(p)); }
  isDir(p: string) { return this.nodes.get(norm(p))?.t === 'd'; }
  readText(p: string) { const n = this.need(p); if (n.t !== 'f') throw err('EISDIR', p); return dec.decode(n.d); }
  writeText(p: string, s: string) { this.write(p, enc.encode(s)); }
  write(p: string, d: Uint8Array) {
    p = norm(p);
    const par = this.nodes.get(parent(p));
    if (!par) throw err('ENOENT', p);
    if (par.t !== 'd') throw err('ENOTDIR', p);
    const cur = this.nodes.get(p);
    if (cur?.t === 'd') throw err('EISDIR', p);
    if (!cur && ++this.files > 4000) throw err('ENOSPC', p);
    this.nodes.set(p, { t: 'f', d: d.slice(), m: this.now() });
  }
  mkdir(p: string) {
    p = norm(p);
    if (this.nodes.has(p)) throw err('EEXIST', p);
    const par = this.nodes.get(parent(p));
    if (!par) throw err('ENOENT', p);
    if (par.t !== 'd') throw err('ENOTDIR', p);
    this.nodes.set(p, { t: 'd', m: this.now() });
  }
  mkdirp(p: string) { const parts = norm(p).split('/').filter(Boolean); let c = ''; for (const s of parts) { c += '/' + s; if (!this.nodes.has(c)) this.mkdir(c); else if (!this.isDir(c)) throw err('ENOTDIR', c); } }
  list(p: string): string[] {
    p = norm(p); const n = this.need(p); if (n.t !== 'd') throw err('ENOTDIR', p);
    const pre = p === '/' ? '/' : p + '/';
    const out: string[] = [];
    for (const k of this.nodes.keys()) if (k !== p && k.startsWith(pre) && !k.slice(pre.length).includes('/')) out.push(k.slice(pre.length));
    return out.sort();
  }
  remove(p: string, recursive = false) {
    p = norm(p); const n = this.need(p);
    if (n.t === 'd') {
      if (!recursive && this.list(p).length) throw err('ENOTEMPTY', p);
      for (const k of [...this.nodes.keys()]) if (k.startsWith(p + '/')) { if (this.nodes.get(k)!.t === 'f') this.files--; this.nodes.delete(k); }
    } else this.files--;
    if (p !== '/') this.nodes.delete(p);
  }
  copyTree(from: string, to: string) {
    from = norm(from); to = norm(to);
    for (const [k, n] of [...this.nodes]) {
      if (k !== from && !k.startsWith(from + '/')) continue;
      const dst = to + k.slice(from.length);
      if (n.t === 'd') { if (!this.nodes.has(dst)) this.nodes.set(dst, { t: 'd', m: this.now() }); }
      else { if (!this.nodes.has(dst)) this.files++; this.nodes.set(dst, { t: 'f', d: n.d.slice(), m: this.now() }); }
    }
  }

  // ---- isomorphic-git "promises" fs ----
  promises = {
    readFile: async (p: string, o?: { encoding?: string } | string) => {
      const n = this.need(p); if (n.t !== 'f') throw err('EISDIR', p);
      const e = typeof o === 'string' ? o : o?.encoding;
      return e === 'utf8' ? dec.decode(n.d) : n.d.slice();
    },
    writeFile: async (p: string, d: Uint8Array | string) => { this.write(p, typeof d === 'string' ? enc.encode(d) : d); },
    unlink: async (p: string) => { const n = this.need(p); if (n.t === 'd') throw err('EISDIR', p); this.remove(p); },
    readdir: async (p: string) => this.list(p),
    mkdir: async (p: string) => { this.mkdir(p); },
    rmdir: async (p: string) => { const n = this.need(p); if (n.t !== 'd') throw err('ENOTDIR', p); this.remove(p); },
    stat: async (p: string) => this.st(p),
    lstat: async (p: string) => this.st(p),
    readlink: async (p: string) => { throw err('ENOENT', p); },
    symlink: async (_t: string, p: string) => { throw err('EPERM', p); },
    chmod: async () => {},
  };
  private st(p: string) {
    const n = this.need(p);
    const size = n.t === 'f' ? n.d.length : 0;
    const ms = n.m;
    return {
      type: n.t === 'f' ? 'file' : 'dir', mode: n.t === 'f' ? 0o100644 : 0o40000, size, ino: 0, uid: 1, gid: 1, dev: 1,
      mtimeMs: ms, ctimeMs: ms, mtime: new Date(ms), ctime: new Date(ms),
      isFile: () => n.t === 'f', isDirectory: () => n.t === 'd', isSymbolicLink: () => false,
    };
  }
}
