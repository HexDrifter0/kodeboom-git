// The Terminal + Git course. Each level: a working script of commands -> break it on purpose -> fix it / build something.
// The "code" is a script: one command per line, run top to bottom in a fresh terminal (real Git, in memory).
import type { RunResult, Setup, Shell } from './shell';
import { friendly } from './errors';

export interface Stage {
  goal: string;
  pass: (r: RunResult, code: string) => boolean;
  win: string;
  nudge?: (r: RunResult, code: string) => Nudge;
  nudges?: string[]; // hint texts (Spanish source; translated in locales/)
}
export type Nudge = { i: number; v?: Record<string, string | number> } | null;
const N = (i: number, v?: Record<string, string | number>): Nudge => ({ i, v });

// ---- names per language ----
// tok() translates Spanish folder, file, branch and message names with the current language's map.
let CODE: Record<string, string> = {};
let CODE_RE: RegExp | null = null;
export function setCodeMap(map: Record<string, string>): void {
  CODE = map;
  const keys = Object.keys(map).sort((a, b) => b.length - a.length).map((k) => k.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'));
  CODE_RE = keys.length ? new RegExp(`(?<![\\p{L}\\p{N}_-])(?:${keys.join('|')})(?![\\p{L}\\p{N}_-])`, 'gu') : null;
}
export const tok = (s: string): string => (CODE_RE ? s.replace(CODE_RE, (m) => CODE[m] ?? m) : s);

export interface Level {
  id: string;
  n: number;
  title: string;
  tag: string;
  learn: string[];
  starter: string;
  setup?: Setup;
  breakIt: Stage;
  fixIt: Stage;
  final?: boolean;
}

export const kind = (r: RunResult) => (r.error ? friendly(r.error).kind : null);
const kinds = (r: RunResult) => r.errors.map((e) => friendly(e).kind);
const ok = (r: RunResult) => !r.error;
const outs = (r: RunResult) => r.logs.filter((l) => l.level === 'log').map((l) => l.text);
export const same = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b);
const lines = (c: string) => c.split('\n').map((l) => l.replace(/#.*$/, '').trim()).filter(Boolean);
const uses = (c: string, re: RegExp) => lines(c).some((l) => re.test(l));
const T = tok;
const F = (r: RunResult, p: string) => r.state.files[T(p)];
const R = (r: RunResult) => r.state.repo;
const clean = (r: RunResult) => { const x = R(r); return !!x && !x.staged.length && !x.modified.length && !x.untracked.length && !x.conflicts.length && !x.merging; };

// ---- scenario helpers (run before the learner's script) ----
const HTML = '<h1>Mi web</h1>\n';
async function repo(sh: Shell, files: Record<string, string>, msgs: string[] = ['primer commit']) {
  await sh.exec(`mkdir ${T('proyecto')}\ncd ${T('proyecto')}\ngit init`);
  const ks = Object.keys(files);
  ks.forEach((k) => sh.write(`${T('proyecto')}/${T(k)}`, T(files[k])));
  await sh.exec(`git add .\ngit commit -m "${T(msgs[0])}"\ncd ~`);
}

const L = (o: Omit<Level, 'n'>) => o as Level;

export const LEVELS: Level[] = [
  L({
    id: 'donde', title: '¿Dónde estoy?', tag: 'pwd ls cd',
    learn: ['La terminal es tu ordenador sin ventanitas: escribes una orden y pulsas Enter. Aquí cada línea es una orden, y Ejecutar las lanza de arriba abajo.', '`pwd` dice dónde estás, `ls` lo que hay, `cd carpeta` entra y `cd ..` sube un nivel.'],
    starter: 'pwd\nls\ncd juegos\nls\n',
    setup: async (sh) => { sh.write(T('juegos/minecraft/mundo.txt'), 'seed 42\n'); sh.write(T('juegos/siege/ops.txt'), 'Ash\n'); sh.write(T('notas.txt'), 'hola\n'); },
    breakIt: {
      goal: 'Rómpelo: escribe mal la carpeta (cd jeugos) y dale a Ejecutar.',
      pass: (r) => kind(r) === 'no-such-file',
      win: 'Primer crash. La terminal no adivina: o escribes el nombre exacto, o nada.',
    },
    fixIt: {
      goal: 'Arréglalo y acaba dentro de la carpeta minecraft (está dentro de juegos). Usa pwd al final para comprobarlo.',
      pass: (r) => ok(r) && r.state.cwd === T('juegos/minecraft') && outs(r).at(-1)?.endsWith(T('/juegos/minecraft')) === true,
      win: 'Ya te mueves por carpetas como un hacker de peli (sin las gafas de sol).',
      nudge: (r) => (!ok(r) ? null : r.state.cwd !== T('juegos/minecraft') ? N(0, { cwd: '~/' + r.state.cwd }) : N(1)),
      nudges: ['Acabas en {cwd}. Tienes que acabar en ~/juegos/minecraft: cd juegos y luego cd minecraft (o cd juegos/minecraft).', 'Estás en el sitio. Ahora termina con pwd para que se vea.'],
    },
  }),
  L({
    id: 'archivos', title: 'Crear cosas', tag: 'mkdir echo cat',
    learn: ['`mkdir web` crea una carpeta. `touch a.txt` crea un archivo vacío.', '`echo "hola" > a.txt` escribe dentro del archivo (y borra lo que hubiera). `cat a.txt` te enseña lo que tiene.'],
    starter: 'mkdir web\ncd web\necho "Hola" > index.html\ncat index.html\n',
    breakIt: {
      goal: 'Rómpelo: al final, intenta entrar en el archivo: cd index.html',
      pass: (r) => kind(r) === 'not-dir',
      win: 'Un archivo no es una carpeta. Ahora ya lo sabe tu terminal y lo sabes tú.',
    },
    fixIt: {
      goal: 'Arréglalo y monta esto: la carpeta web con un index.html que diga exactamente Hola, Kodeboom y una carpeta img dentro de web.',
      pass: (r) => ok(r) && F(r, 'web/index.html')?.trim() === T('Hola, Kodeboom') && r.state.dirs.includes(T('web/img')),
      win: 'Tu primera web, montada a mano desde la terminal.',
      nudge: (r) => (!ok(r) ? null : F(r, 'web/index.html')?.trim() !== T('Hola, Kodeboom') ? N(0, { got: F(r, 'web/index.html')?.trim() ?? '(no existe)' }) : N(1)),
      nudges: ['index.html tiene: {got}. Tiene que tener justo: Hola, Kodeboom (con echo "..." > index.html).', 'Falta la carpeta img dentro de web: mkdir img (estando en web).'],
    },
  }),
  L({
    id: 'ordenar', title: 'Ordenar el desastre', tag: 'mv rm',
    learn: ['`mv foto.png img/` mueve un archivo a otra carpeta. `mv viejo.txt nuevo.txt` le cambia el nombre.', '`rm archivo` borra para siempre: aquí no hay papelera. Para una carpeta entera: `rm -r carpeta`.'],
    starter: 'cd escritorio\nls\nmv foto.png fotos/\nls\n',
    setup: async (sh) => { sh.write(T('escritorio/foto.png'), 'png'); sh.write(T('escritorio/basura.txt'), 'nada\n'); sh.write(T('escritorio/viejo/x.txt'), 'x'); sh.write(T('escritorio/fotos/.keep'), ''); },
    breakIt: {
      goal: 'Rómpelo: borra la carpeta viejo sin el -r: rm viejo',
      pass: (r) => kind(r) === 'is-dir',
      win: 'rm sin -r se niega a borrar carpetas. Es su forma de preguntar "¿seguro?".',
    },
    fixIt: {
      goal: 'Arréglalo y deja el escritorio limpio: foto.png dentro de fotos, sin basura.txt y sin la carpeta viejo.',
      pass: (r) => ok(r) && !!F(r, 'escritorio/fotos/foto.png') !== false && F(r, 'escritorio/fotos/foto.png') !== undefined && !(T('escritorio/basura.txt') in r.state.files) && !r.state.dirs.includes(T('escritorio/viejo')),
      win: 'Escritorio limpio. Ojalá tu cuarto fuera tan fácil.',
      nudge: (r) => (!ok(r) ? null : F(r, 'escritorio/fotos/foto.png') === undefined ? N(0) : T('escritorio/basura.txt') in r.state.files ? N(1) : N(2)),
      nudges: ['foto.png tiene que acabar dentro de fotos: mv foto.png fotos/', 'Sigue ahí basura.txt: rm basura.txt', 'Sigue ahí la carpeta viejo: rm -r viejo'],
    },
  }),
  L({
    id: 'init', title: 'Nace un repo', tag: 'git init',
    learn: ['Git guarda la historia de tu proyecto: cada versión, quién la hizo y por qué.', '`git init` convierte una carpeta en un repositorio (repo). Desde ahí, `git status` te cuenta cómo va todo.'],
    starter: 'mkdir proyecto\ncd proyecto\ngit init\ngit status\n',
    breakIt: {
      goal: 'Rómpelo: borra la línea git init.',
      pass: (r) => kind(r) === 'not-repo',
      win: 'Sin git init no hay repo. Es el error que verás mil veces en tu vida.',
    },
    fixIt: {
      goal: 'Arréglalo y crea el repo, pero esta vez mete dentro un archivo README.md con el texto # Proyecto antes del git status.',
      pass: (r) => ok(r) && R(r)?.dir === T('proyecto') && F(r, 'proyecto/README.md')?.trim() === T('# Proyecto') && R(r)!.untracked.includes('README.md'),
      win: 'Repo creado. Fíjate: git status dice que README.md está "untracked", Git lo ve pero aún no lo vigila.',
      nudge: (r) => (!ok(r) ? null : R(r)?.dir !== T('proyecto') ? N(0) : N(1)),
      nudges: ['El repo tiene que estar en la carpeta proyecto.', 'Falta README.md con # Proyecto dentro: echo "# Proyecto" > README.md'],
    },
  }),
  L({
    id: 'add', title: 'Preparar cambios', tag: 'git add',
    learn: ['Git no guarda nada solo. Primero eliges qué entra en la foto con `git add archivo`. Eso se llama preparar (stage).', '`git add .` prepara todo lo que hay en la carpeta. `git status` te dice qué está preparado (en verde, en un terminal de verdad).'],
    starter: 'cd proyecto\ngit status\ngit add index.html\ngit status\n',
    setup: async (sh) => { await sh.exec(`mkdir ${T('proyecto')}\ncd ${T('proyecto')}\ngit init`); sh.write(T('proyecto/index.html'), HTML); sh.write(T('proyecto/estilos.css'), 'body { color: hotpink; }\n'); await sh.exec('cd ~'); },
    breakIt: {
      goal: 'Rómpelo: en el git add, escribe mal el nombre: git add indice.html',
      pass: (r) => kind(r) === 'pathspec',
      win: 'pathspec no coincide: la forma fina que tiene Git de decir "ese archivo no lo veo".',
    },
    fixIt: {
      goal: 'Arréglalo y deja preparados los dos archivos: index.html y estilos.css.',
      pass: (r) => ok(r) && same([...(R(r)?.staged ?? [])].sort(), [T('estilos.css'), 'index.html'].sort()),
      win: 'Todo preparado. Todavía no está guardado, eso viene en el siguiente nivel.',
      nudge: (r) => (ok(r) ? N(0, { got: R(r)?.staged.join(', ') || '(nada)' }) : null),
      nudges: ['Preparado ahora: {got}. Tienen que ser los dos: index.html y estilos.css (o git add .).'],
    },
  }),
  L({
    id: 'commit', title: 'Guardar la partida', tag: 'git commit',
    learn: ['`git commit -m "mensaje"` guarda una foto de lo que has preparado. Es un punto de guardado al que siempre puedes volver.', 'El mensaje explica qué has cambiado: "añado la portada", no "cosas".'],
    starter: 'cd proyecto\ngit add index.html\ngit commit -m "primer commit"\ngit log --oneline\n',
    setup: async (sh) => { await sh.exec(`mkdir ${T('proyecto')}\ncd ${T('proyecto')}\ngit init`); sh.write(T('proyecto/index.html'), HTML); await sh.exec('cd ~'); },
    breakIt: {
      goal: 'Rómpelo: borra la línea git add index.html.',
      pass: (r) => kinds(r).includes('nothing-to-commit'),
      win: 'Nada que guardar. Sin git add, el commit va vacío y Git se niega.',
    },
    fixIt: {
      goal: 'Arréglalo y haz dos commits: el primero con index.html y el segundo creando estilos.css. Sin nada pendiente al final.',
      pass: (r) => ok(r) && (R(r)?.commits.length ?? 0) >= 2 && clean(r) && !!R(r)?.commits[0].files[T('estilos.css')],
      win: 'Dos puntos de guardado. Ya tienes historia.',
      nudge: (r) => (!ok(r) ? null : (R(r)?.commits.length ?? 0) < 2 ? N(0, { n: R(r)?.commits.length ?? 0 }) : !clean(r) ? N(1) : N(2)),
      nudges: ['Llevas {n} commit(s). Haz el segundo: echo "body {}" > estilos.css, git add estilos.css, git commit -m "añado estilos"', 'Queda algo sin guardar. Mira git status.', 'El último commit tiene que llevar estilos.css.'],
    },
  }),
  L({
    id: 'historial', title: 'Ver la historia', tag: 'git log, diff',
    learn: ['`git diff` enseña lo que has cambiado y aún no has preparado: con - lo que había y con + lo nuevo.', '`git log --oneline` lista los commits, el más nuevo arriba. `git commit -am "..."` prepara y guarda los archivos que Git ya conocía, todo de una.'],
    starter: 'cd proyecto\necho "<h1>Kodeboom</h1>" > index.html\ngit diff\ngit commit -am "cambio el título"\ngit log --oneline\n',
    setup: async (sh) => repo(sh, { 'index.html': HTML }),
    breakIt: {
      goal: 'Rómpelo: escribe mal commit (git comit -am "cambio el título").',
      pass: (r) => kind(r) === 'git-typo',
      win: 'Git hasta te sugiere el bueno. Es pasivo-agresivo, pero ayuda.',
    },
    fixIt: {
      goal: 'Arréglalo y deja 3 commits en la historia: el título nuevo y otro más en el que index.html tenga una segunda línea <p>Hola</p> (usa >> para añadir sin borrar).',
      pass: (r) => ok(r) && (R(r)?.commits.length ?? 0) >= 3 && clean(r) && /Kodeboom/.test(R(r)!.commits[0].files['index.html'] ?? '') && /<p>Hola<\/p>/.test(R(r)!.commits[0].files['index.html'] ?? ''),
      win: 'Historia con 3 capítulos. Con git log puedes leerla cuando quieras.',
      nudge: (r) => (!ok(r) ? null : (R(r)?.commits.length ?? 0) < 3 ? N(0, { n: R(r)?.commits.length ?? 0 }) : N(1)),
      nudges: ['Llevas {n} commits, faltan para 3. Añade: echo "<p>Hola</p>" >> index.html y git commit -am "añado saludo"', 'El último commit tiene que tener index.html con el título Kodeboom y la línea <p>Hola</p>.'],
    },
  }),
  L({
    id: 'deshacer', title: 'Deshacer', tag: 'git restore',
    learn: ['¿La has liado en un archivo? `git restore archivo` lo deja como en el último commit.', '¿Lo preparaste sin querer? `git restore --staged archivo` lo saca de la preparación (sin tocar tus cambios).'],
    starter: 'cd proyecto\necho "ups" > index.html\ngit status\ngit restore index.html\ncat index.html\n',
    setup: async (sh) => repo(sh, { 'index.html': HTML, 'estilos.css': 'body { color: hotpink; }\n' }),
    breakIt: {
      goal: 'Rómpelo: en el restore, escribe mal el archivo: git restore indice.html',
      pass: (r) => kind(r) === 'pathspec',
      win: 'Git no puede devolver algo que no conoce.',
    },
    fixIt: {
      goal: 'Arréglalo así: rompe también estilos.css con echo, prepáralo con git add, y luego deshazlo todo hasta que git status diga que está limpio.',
      pass: (r, c) => ok(r) && clean(r) && uses(c, /git restore\s+(--staged|-S)/) && uses(c, new RegExp(`git add .*${T('estilos.css').replace('.', '\\.')}|git add \\.`)) && F(r, 'proyecto/estilos.css') === 'body { color: hotpink; }\n',
      win: 'Máquina del tiempo: dominada.',
      nudge: (r, c) => (!ok(r) ? null : !uses(c, /git restore\s+(--staged|-S)/) ? N(0) : N(1)),
      nudges: ['Para sacar algo de la preparación: git restore --staged estilos.css (y luego git restore estilos.css para volver al original).', 'Tiene que quedar limpio y estilos.css como estaba. Mira git status.'],
    },
  }),
  L({
    id: 'ramas', title: 'Universos paralelos', tag: 'git branch, switch',
    learn: ['Una rama es una copia de tu historia donde probar cosas sin romper la buena. La principal se llama `main`.', '`git switch -c nombre` crea una rama y salta a ella. `git switch main` vuelve. `git branch` las lista (la tuya lleva *).'],
    starter: 'cd proyecto\ngit branch\ngit switch -c portada\ngit branch\n',
    setup: async (sh) => repo(sh, { 'index.html': HTML }),
    breakIt: {
      goal: 'Rómpelo: quita el -c del switch (git switch portada).',
      pass: (r) => kind(r) === 'invalid-ref',
      win: 'Sin -c, Git busca una rama que ya exista. Y no existe.',
    },
    fixIt: {
      goal: 'Arréglalo y crea la rama modo-oscuro, haz en ella un commit con un archivo oscuro.css, y vuelve a main. En main no debe estar oscuro.css.',
      pass: (r) => ok(r) && R(r)?.branch === 'main' && !!R(r)?.tips[T('modo-oscuro')]?.files.includes(T('oscuro.css')) && !(T('proyecto/oscuro.css') in r.state.files) && clean(r),
      win: 'Magia: en main no hay oscuro.css, en modo-oscuro sí. Dos universos, un repo.',
      nudge: (r) => (!ok(r) ? null : !R(r)?.tips[T('modo-oscuro')] ? N(0) : !R(r)?.tips[T('modo-oscuro')]?.files.includes(T('oscuro.css')) ? N(1) : N(2)),
      nudges: ['Falta la rama: git switch -c modo-oscuro', 'En modo-oscuro, crea oscuro.css, git add y git commit -m "..."', 'Termina en main y sin nada pendiente: git switch main'],
    },
  }),
  L({
    id: 'fusionar', title: 'Juntar ramas', tag: 'git merge',
    learn: ['Cuando una rama está lista, la juntas con main: te pones en main y haces `git merge nombre`.', 'Después puedes borrar la rama con `git branch -d nombre`. Los commits se quedan en main.'],
    starter: 'cd proyecto\ngit switch main\ngit merge modo-oscuro\ngit log --oneline\n',
    setup: async (sh) => { await repo(sh, { 'index.html': HTML }); await sh.exec(`cd ${T('proyecto')}\ngit switch -c ${T('modo-oscuro')}`); sh.write(T('proyecto/oscuro.css'), 'body { background: black; }\n'); await sh.exec(`git add .\ngit commit -m "${T('modo oscuro')}"\ncd ~`); },
    breakIt: {
      goal: 'Rómpelo: escribe mal la rama en el merge: git merge modo-oscruo',
      pass: (r) => kind(r) === 'invalid-ref',
      win: 'No se puede juntar con una rama que no existe. Ni con buena voluntad.',
    },
    fixIt: {
      goal: 'Arréglalo: junta modo-oscuro en main y luego borra la rama modo-oscuro. Que solo quede main, con oscuro.css dentro.',
      pass: (r) => ok(r) && same(R(r)?.branches, ['main']) && R(r)?.branch === 'main' && T('proyecto/oscuro.css') in r.state.files,
      win: 'Rama juntada y recogida. Así trabajan los equipos de verdad.',
      nudge: (r) => (!ok(r) ? null : !(T('proyecto/oscuro.css') in r.state.files) ? N(0) : N(1)),
      nudges: ['oscuro.css aún no está en main: git merge modo-oscuro (estando en main).', 'Ya está juntada. Ahora bórrala: git branch -d modo-oscuro'],
    },
  }),
  L({
    id: 'conflicto', title: 'Conflicto', tag: '<<<<<<< =======',
    learn: ['Si dos ramas cambian la misma línea, Git no elige por ti: marca un conflicto en el archivo con <<<<<<<, ======= y >>>>>>>.', 'Lo arreglas escribiendo el archivo como debe quedar (sin las marcas), luego `git add archivo` y `git commit -m "..."`.'],
    starter: 'cd proyecto\ngit branch\ncat titulo.txt\n',
    setup: async (sh) => {
      await repo(sh, { 'titulo.txt': 'Mi web\n' });
      await sh.exec(`cd ${T('proyecto')}\ngit switch -c ${T('rival')}`); sh.write(T('proyecto/titulo.txt'), T('Web de Slime') + '\n');
      await sh.exec(`git commit -am "${T('título de Slime')}"\ngit switch main`); sh.write(T('proyecto/titulo.txt'), T('Web de Boomy') + '\n');
      await sh.exec(`git commit -am "${T('título de Boomy')}"\ncd ~`);
    },
    breakIt: {
      goal: 'Rómpelo: al final, junta la rama rival: git merge rival. Spoiler: las dos cambiaron el título.',
      pass: (r) => kinds(r).includes('conflict'),
      win: 'Tu primer conflicto. No es un error tuyo: es Git pidiéndote que decidas.',
    },
    fixIt: {
      goal: 'Arréglalo: haz el merge, deja titulo.txt con el texto Web de Boomy y Slime (sin marcas), y termina la fusión con un commit.',
      pass: (r) => !!R(r) && R(r)!.commits[0]?.parents === 2 && clean(r) && F(r, 'proyecto/titulo.txt')?.trim() === T('Web de Boomy y Slime'),
      win: 'Conflicto resuelto. Esto, en un equipo real, te convierte en la persona a la que llaman.',
      nudge: (r) => (R(r)?.conflicts.length ? N(0) : R(r)?.merging ? N(1) : R(r)?.commits[0]?.parents !== 2 ? N(2) : N(3)),
      nudges: ['El conflicto sigue abierto. Escribe el título bueno: echo "Web de Boomy y Slime" > titulo.txt y luego git add titulo.txt', 'Ya está marcado como resuelto. Ciérralo: git commit -m "junto los títulos"', 'Falta el git merge rival (y resolverlo).', 'titulo.txt tiene que decir justo: Web de Boomy y Slime'],
    },
  }),
  L({
    id: 'github', title: 'A la nube', tag: 'git remote, push',
    learn: ['GitHub guarda una copia de tu repo en internet. Aquí es un GitHub de mentira, pero los comandos son los de verdad.', '`git remote add origin URL` conecta tu repo con el de GitHub. `git push -u origin main` sube tus commits.'],
    starter: 'cd proyecto\ngit remote add origin https://github.com/boomy/mi-web.git\ngit push -u origin main\n',
    setup: async (sh) => { await repo(sh, { 'index.html': HTML }); await sh.hubRepo(T('mi-web')); },
    breakIt: {
      goal: 'Rómpelo: escribe mal la URL (mi-wbe en vez de mi-web).',
      pass: (r) => kind(r) === 'repo-not-found',
      win: 'Repository not found. Una letra mal en la URL y GitHub no te conoce.',
    },
    fixIt: {
      goal: 'Arréglalo, y después del primer push haz otro commit (por ejemplo, un README.md) y súbelo también. GitHub tiene que tener los 2 commits.',
      pass: (r) => ok(r) && R(r)?.remoteCommits === 2 && R(r)?.remoteBranches.main === R(r)?.commits[0]?.oid && clean(r),
      win: 'Tu código ya vive en la nube. Si se te quema el portátil, sigue ahí.',
      nudge: (r) => (ok(r) ? N(0, { n: R(r)?.remoteCommits ?? 0 }) : null),
      nudges: ['GitHub tiene {n} commit(s). Haz otro commit y vuelve a hacer git push.'],
    },
  }),
  L({
    id: 'proyecto', title: 'Proyecto final: tu primer repo', tag: 'todo junto', final: true,
    learn: ['Desde cero: carpeta, repo, archivos, commits, una rama y a GitHub. Lo que hace un programador cualquier lunes.', 'Tienes esperando en GitHub un repo vacío: https://github.com/boomy/portfolio.git'],
    starter: 'mkdir mi-portfolio\ncd mi-portfolio\ngit init\necho "# Mi portfolio" > README.md\ngit remote add origin https://github.com/boomy/portfolio.git\ngit push -u origin main\n',
    setup: async (sh) => { await sh.hubRepo(T('portfolio')); },
    breakIt: {
      goal: 'Rómpelo: dale a Ejecutar tal cual. Falta algo antes del push...',
      pass: (r) => kinds(r).includes('no-commits'),
      win: 'No puedes subir una historia que no existe. Primero commit, luego push.',
    },
    fixIt: {
      goal: 'Arréglalo y entrega: en mi-portfolio, un README.md y un index.html, al menos 3 commits, una rama que juntes en main con git merge, y todo subido a GitHub. Nada pendiente al final.',
      pass: (r, c) => finalStep(r, c) < 0,
      win: '¡Proyecto final hecho! Repo creado, historia, ramas y subido a GitHub. Ya hablas el idioma de cualquier equipo de programación.',
      nudge: (r, c) => (ok(r) ? N(finalStep(r, c)) : null),
      nudges: ['El repo tiene que estar en la carpeta mi-portfolio.', 'Faltan archivos: README.md e index.html dentro de mi-portfolio.', 'Hacen falta al menos 3 commits.', 'Falta una rama juntada en main: git switch -c algo, un commit, git switch main, git merge algo.', 'Queda algo sin guardar. Mira git status.', 'GitHub no tiene tu último commit. Termina con git push.'],
    },
  }),
];
LEVELS.forEach((l, i) => ((l as Level).n = i + 1));

function finalStep(r: RunResult, c: string): number {
  const x = R(r);
  if (!x || x.dir !== T('mi-portfolio')) return 0;
  if (!(T('mi-portfolio/README.md') in r.state.files) || !(T('mi-portfolio/index.html') in r.state.files)) return 1;
  if (x.commits.length < 3) return 2;
  if (!uses(c, /^git merge\s+\S/) || x.branch !== 'main') return 3;
  if (!clean(r)) return 4;
  if (x.remoteBranches.main !== x.commits[0]?.oid) return 5;
  return -1;
}

// ---- translation overlay ----
export interface LevelText {
  title: string;
  tag: string;
  learn: string[];
  breakGoal: string;
  breakWin: string;
  fixGoal: string;
  fixWin: string;
  breakNudges?: string[];
  fixNudges?: string[];
}
export type LevelsPack = Record<string, LevelText>;

export function textOf(l: Level): LevelText {
  return {
    title: l.title, tag: l.tag, learn: l.learn,
    breakGoal: l.breakIt.goal, breakWin: l.breakIt.win, fixGoal: l.fixIt.goal, fixWin: l.fixIt.win,
    ...(l.breakIt.nudges ? { breakNudges: l.breakIt.nudges } : {}),
    ...(l.fixIt.nudges ? { fixNudges: l.fixIt.nudges } : {}),
  };
}

export function localizeLevels(pack: LevelsPack | null, code: Record<string, string>): Level[] {
  setCodeMap(code);
  return LEVELS.map((l) => {
    const t = pack?.[l.id] ?? textOf(l);
    const st = (s: Stage, goal: string, win: string, nudges?: string[]): Stage => ({
      ...s, goal, win, nudges: nudges ?? s.nudges,
    });
    return {
      ...l, title: t.title, tag: t.tag, learn: t.learn, starter: tok(l.starter),
      breakIt: st(l.breakIt, t.breakGoal, t.breakWin, t.breakNudges),
      fixIt: st(l.fixIt, t.fixGoal, t.fixWin, t.fixNudges),
    };
  });
}

export function nudgeText(st: Stage, n: Nudge): string | null {
  if (!n) return null;
  const s = st.nudges?.[n.i];
  return s ? s.replace(/\{(\w+)\}/g, (m, k: string) => (n.v && k in n.v ? String(n.v[k]) : m)) : null;
}
