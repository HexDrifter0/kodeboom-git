// Friendly "colega" error engine for the terminal and Git: maps real bash/git messages to a friendly line + hint.
// The real error is always shown too (small), so people learn to read it.

export interface RawError {
  name: string;
  message: string;
  line?: number;
}

export interface FriendlyError {
  kind: string;
  title: string;
  hint: string;
  real: string;
  line?: number;
}

type M = RegExpMatchArray | null;
interface Rule {
  kind: string;
  test: (e: RawError) => RegExpMatchArray | boolean | null;
  vars?: (m: M, e: RawError) => Record<string, string>;
}

export interface ErrText {
  title: string;
  hint: string;
  [variant: string]: string;
}
export type ErrPack = Record<string, ErrText>;

// Spanish is the source. Other languages come in through setErrorPack().
export const ES_ERRORS: ErrPack = {
  'not-repo': { title: 'Git no encuentra ningún repositorio aquí. Esta carpeta no está controlada por Git.', hint: 'O haces git init para crear uno, o haces cd a la carpeta del repo. pwd te dice dónde estás.' },
  'cmd-not-found': { title: 'La terminal no conoce ningún comando llamado {name}.', hint: 'Casi siempre es una letra cambiada. Mira cómo lo has escrito, letra a letra.' },
  'git-typo': { title: 'Git no tiene ningún comando llamado {typed}.', hint: 'Git sospecha que querías decir {guess}. Las erratas son el deporte nacional de la terminal.' },
  'git-typo-none': { title: 'Git no tiene ningún comando llamado {typed}.', hint: 'Revisa cómo lo has escrito. git help te enseña los que hay.' },
  'nothing-to-commit': { title: 'No hay nada preparado para el commit. Git solo guarda lo que has metido con git add.', hint: 'Primero git add archivo (o git add .), luego git commit -m "mensaje". git status te dice qué está preparado.' },
  'no-message': { title: 'El commit necesita un mensaje que diga qué has cambiado.', hint: 'Escríbelo con -m y entre comillas: git commit -m "añado la portada"' },
  pathspec: { title: 'Git no encuentra nada llamado {name}.', hint: 'Mira el nombre exacto con ls (o git branch si era una rama). Mayúsculas y puntos cuentan.' },
  'no-such-file': { title: 'Ese archivo o carpeta no existe: {name}.', hint: 'ls te enseña lo que hay donde estás, y pwd te dice dónde estás.' },
  'not-dir': { title: '{name} es un archivo, no una carpeta. No puedes entrar ahí.', hint: 'cd solo entra en carpetas. Para ver un archivo, usa cat.' },
  'is-dir': { title: '{name} es una carpeta, no un archivo.', hint: 'Para mirar dentro de una carpeta usa ls. Para borrarla entera, rm -r.' },
  'file-exists': { title: 'Ya existe algo llamado {name}.', hint: 'Elige otro nombre, o usa lo que ya tienes.' },
  'branch-exists': { title: 'Ya tienes una rama llamada {name}.', hint: 'Para ir a ella: git switch {name}. Para crear otra, ponle otro nombre.' },
  'invalid-ref': { title: 'No existe ninguna rama llamada {name}.', hint: 'git branch te enseña las ramas que hay. Para crearla y saltar a ella: git switch -c {name}' },
  'no-commits': { title: 'Todavía no hay ningún commit. Sin commits no hay historia, ni ramas, ni nada que subir.', hint: 'Haz tu primer commit: git add . y luego git commit -m "primer commit"' },
  overwritten: { title: 'Git se niega: tienes cambios sin guardar que se perderían.', hint: 'Guárdalos antes con git add y git commit (o descártalos con git restore archivo). Luego vuelve a probar.' },
  conflict: { title: 'Conflicto. Las dos ramas cambiaron la misma línea y Git no sabe con cuál quedarse.', hint: 'Abre el archivo: verás <<<<<<<, ======= y >>>>>>>. Deja el texto bueno, quita esas marcas, y luego git add archivo y git commit.' },
  unmerged: { title: 'Tienes un conflicto a medio resolver. Git no te deja seguir hasta que lo termines.', hint: 'Arregla el archivo, márcalo con git add archivo y cierra la fusión con git commit -m "mensaje".' },
  'no-remote': { title: 'Tu repo no sabe a dónde subir. No tiene ningún remoto configurado.', hint: 'Conéctalo con GitHub: git remote add origin https://github.com/boomy/NOMBRE.git' },
  'repo-not-found': { title: 'Esa dirección de GitHub no existe.', hint: 'Revisa la URL letra a letra. git remote -v te enseña la que has puesto.' },
  rejected: { title: 'GitHub rechaza tu push: allí hay commits que tú no tienes.', hint: 'Primero tráelos con git pull, y luego vuelve a hacer git push.' },
  'remote-exists': { title: 'Ya tienes un remoto con ese nombre.', hint: 'git remote -v te enseña cuál es.' },
  'delete-current': { title: 'No puedes borrar la rama en la que estás. Sería serrar la rama en la que estás sentado.', hint: 'Cámbiate antes a otra: git switch main. Luego bórrala.' },
  'unclosed-quote': { title: 'Te has dejado unas comillas abiertas.', hint: 'Lo que abres con " lo cierras con ". Mira la línea marcada.' },
  denied: { title: 'Eso no se puede tocar desde aquí.', hint: 'Quédate dentro de tu carpeta (~). La carpeta .git es de Git: no la toques a mano.' },
  unsupported: { title: 'Eso no está en este curso (todavía).', hint: 'Mira el mensaje de abajo: te dice qué usar en su lugar.' },
  'bad-branch-name': { title: '{name} no vale como nombre de rama.', hint: 'Usa letras, números y guiones, sin espacios: nueva-portada' },
  unknown: { title: 'Algo raro ha pasado y ni yo sé muy bien qué. Pasa hasta en las mejores familias.', hint: 'Deshaz lo último que cambiaste y prueba otra vez.' },
};

let TEXT: ErrPack = ES_ERRORS;
export function setErrorPack(p: ErrPack): void {
  TEXT = p;
}
const fillT = (s: string, v: Record<string, string>) => s.replace(/\{(\w+)\}/g, (x, k: string) => v[k] ?? x);
const msg = (re: RegExp) => (e: RawError) => e.message.match(re);
const g1 = (k: string) => (m: M) => ({ [k]: m?.[1] ?? '' });

export const RULES: Rule[] = [
  { kind: 'unclosed-quote', test: msg(/unexpected EOF while looking for matching/) },
  { kind: 'cmd-not-found', test: msg(/^bash: (\S+): command not found/), vars: g1('name') },
  { kind: 'git-typo', test: msg(/^git: '([^']+)' is not a git command[\s\S]*similar command is\s+(\S+)/), vars: (m) => ({ typed: m?.[1] ?? '', guess: m?.[2] ?? '' }) },
  { kind: 'git-typo-none', test: msg(/^git: '([^']+)' is not a git command/), vars: (m) => ({ typed: m?.[1] ?? '' }) },
  { kind: 'not-repo', test: msg(/not a git repository/) },
  { kind: 'no-message', test: msg(/empty commit message/) },
  { kind: 'unmerged', test: msg(/unmerged files|resolve your current index|not concluded your merge/) },
  { kind: 'nothing-to-commit', test: msg(/nothing to commit|no changes added to commit/) },
  { kind: 'conflict', test: msg(/CONFLICT/) },
  { kind: 'overwritten', test: msg(/would be overwritten/) },
  { kind: 'no-commits', test: msg(/does not have any commits yet|not a valid object name|yet to be born|src refspec/) },
  { kind: 'branch-exists', test: msg(/a branch named '([^']+)' already exists/), vars: g1('name') },
  { kind: 'bad-branch-name', test: msg(/'([^']*)' is not a valid branch name/), vars: g1('name') },
  { kind: 'delete-current', test: msg(/cannot delete branch/) },
  { kind: 'invalid-ref', test: msg(/invalid reference: (\S+)|merge: (\S+) - not something|branch '([^']+)' not found/), vars: (m) => ({ name: m?.[1] ?? m?.[2] ?? m?.[3] ?? '' }) },
  { kind: 'pathspec', test: msg(/pathspec '([^']+)' did not match/), vars: g1('name') },
  { kind: 'no-remote', test: msg(/No configured push destination|does not appear to be a git repository/) },
  { kind: 'repo-not-found', test: msg(/Repository not found/) },
  { kind: 'rejected', test: msg(/\[rejected\]/) },
  { kind: 'remote-exists', test: msg(/remote \S+ already exists/) },
  { kind: 'not-dir', test: msg(/^(?:bash: )?\w+: (?:cannot \w+ )?'?([^':]+?)'?: Not a directory/), vars: g1('name') },
  { kind: 'is-dir', test: msg(/'?([^':\s]+)'?: Is a directory/), vars: g1('name') },
  { kind: 'file-exists', test: msg(/'([^']+)': File exists/), vars: g1('name') },
  { kind: 'no-such-file', test: msg(/'?([^':\s]+)'?: No such file or directory/), vars: g1('name') },
  { kind: 'denied', test: msg(/Permission denied|refusing to remove|nice try|outside repository/) },
  { kind: 'unsupported', test: msg(/^Kodeboom|^bash: Kodeboom|^error: Kodeboom/) },
];

export function friendly(e: RawError): FriendlyError {
  const real = e.message || e.name;
  for (const r of RULES) {
    const res = r.test(e);
    if (res) {
      const mm = typeof res === 'object' ? res : null;
      const v = r.vars?.(mm, e) ?? {};
      const t = TEXT[r.kind] ?? ES_ERRORS[r.kind];
      return { kind: r.kind, title: fillT(t.title, v), hint: fillT(t.hint, v), real, line: e.line };
    }
  }
  const u = TEXT.unknown ?? ES_ERRORS.unknown;
  return { kind: 'unknown', title: u.title, hint: u.hint, real, line: e.line };
}
