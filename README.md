# Kodeboom Git

**Aprende la terminal y Git rompiéndolos.** 12 niveles + tu primer repo subido a GitHub como proyecto final. Git de verdad en tu navegador. Gratis, sin cuentas.

Live: https://kodeboom-git.pages.dev · Roadmap: https://kodeboom.pages.dev

Every level has two steps:

1. **Rómpelo 💥:** you get a working script of commands and a challenge to break it in a specific way. The real bash/Git error is caught and explained "de colega a colega", with the raw message next to it.
2. **Arréglalo 🔧:** you fix it and hit a goal that is checked automatically against the real state of the folder and the repo (files, staging, commits, branches, what GitHub has).

Levels: pwd/ls/cd, mkdir/echo/cat, mv/rm, git init, git add, git commit, git log/diff, git restore, branches, merge, a real merge conflict, remote/push to GitHub, and the final project **your first repo**.

## How it works

A small bash-like shell (pwd, ls, cd, mkdir, touch, echo with `>`/`>>`, cat, rm, mv, `&&`) runs over an in-memory file system. Git commands are real [isomorphic-git](https://isomorphic-git.org) on that file system, so objects, refs, the index and merges are the real thing. "GitHub" is a local bare repo at `https://github.com/boomy/<name>.git`: nothing is ever sent over the network. No learner code is executed as JavaScript.

## Run it

```bash
bun install
bun run dev
bun run check   # typecheck + tests (real shell + Git) + build
```

## Languages

Español, English, Português (BR), Français, Deutsch, Italiano. Add `?lang=en` (or pt, fr, de, it) to force one.

## License

MIT. Part of Kodeboom by HexDrifter.
