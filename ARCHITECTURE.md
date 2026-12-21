# Architecture

## Files

- `src/vfs.ts`: in-memory file system with the `fs.promises` API isomorphic-git needs (readFile, writeFile, mkdir, readdir, stat, lstat, unlink, rmdir…). Hard cap of 4000 entries.
- `src/shell.ts`: `Shell` + `runScript(code, setup)`. Parses each line (quotes, `>`/`>>`, `&&`, `#` comments) and runs pwd/ls/cd/mkdir/touch/echo/cat/rm/mv/help/git. Git subcommands (init, status, add, commit, log, branch, switch/checkout, merge with conflict markers, diff, restore, rm, remote, push, pull, clone) call isomorphic-git. A fake GitHub lives at `/srv/github` as bare repos. Returns logs, errors and a `RepoState` snapshot (cwd, files, staged, commits, branches, tips, remote state) that level checks read.
- `src/runner.ts`: runs in the page (no worker): no learner JavaScript ever runs, only our own command handlers.
- `src/levels.ts`: the 13 levels, each with a `setup` scenario (files, repos, branches) and pass checks on the state; `src/errors.ts`: bash/Git message -> friendly text (about 27 kinds).
- `src/progress.ts`, `src/theme.*`, `public/theme-boot.js`, `src/main.ts`: same as the other Kodeboom courses.

## Security model

| Layer | What it does |
| --- | --- |
| No code execution | Learner input is parsed as commands and dispatched to a fixed list of handlers. There is no eval, Function, worker or iframe. |
| File system | Pure in-memory; paths are normalised and clamped to `/home/boomy`. Writing inside `.git` or leaving home is refused. 4000-entry cap. |
| Network | None. Remote URLs resolve to local bare repos; isomorphic-git's http client is never loaded. CSP `connect-src 'self'`. |
| Page CSP | `default-src 'none'`, `script-src 'self'`, `worker-src 'none'`, no `unsafe-*`, `frame-ancestors 'none'`. |
| Limits | 120 commands per run, 400 output lines, 20k chars of input, large diffs collapse. |

`test/headers.test.ts` fails CI if the CSP loosens.

## UI languages (i18n)

The UI speaks es, en, pt (Brazil), fr, de and it. Spanish is the source text.

- `src/i18n.ts` picks the language: `?lang=xx` in the URL, then the saved choice (`localStorage["kodeboom:lang"]`), then the browser language, then English. It is copied as-is into every course site.
- `public/theme-boot.js` sets `<html lang>` before first paint and hides the page for at most 1.5 s while the text is swapped, so there is no flash of Spanish.
- `src/locales/<id>.ts` holds one pack per language. Tests check that every pack has every key and the same `{placeholders}` as Spanish.
- Links between sites carry `?lang=`, so the choice follows the learner from the hub to a course.
- SEO: Spanish is the canonical URL; other languages are `?lang=xx`. `hreflang` alternates (plus `x-default`) are in the HTML, and `applyMeta` sets title, description, `og:locale` and canonical per language.
### Courses

Level text lives in the language packs. File, folder and branch names and commit messages are written in Spanish and translated with a per-language map (`tok()`); commands, flags and Git's own output never change. A test runs every level solution through every language.

## Tests

`test/levels.test.ts` proves every break step breaks the expected way, every reference fix passes and a wrong one doesn't, in every language. `test/errors.test.ts` maps real shell/Git messages to friendly kinds and covers the shell (quotes, home clamp, .git protection, command cap, push/pull against the fake GitHub).

## Pre-release security review

Run before launch on 2026-12-21 with DeepSeek (a different AI from the one that built it), against 12 points: secrets, headers/CSP, CORS, rate limits, upload limits, deps, debug off, private files, sandbox escape/input validation, XSS, storage/privacy, CI security.

Result: no FAIL (9 PASS, 3 NA). CI actions pinned to commit SHAs, audit at moderate.
