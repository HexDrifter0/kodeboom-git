import { describe, expect, it, afterAll } from 'vitest';
import { LEVELS, localizeLevels, nudgeText, setCodeMap, textOf, tok } from '../src/levels';
import { friendly, ES_ERRORS, RULES } from '../src/errors';
import { PACKS } from '../src/locales';
import { LOCALES } from '../src/i18n';
import { runLevel } from './harness';



const CASES: Record<string, { broken: string; fixed: string; wrong?: string }> = {
  donde: { broken: 'pwd\nls\ncd jeugos\nls\n', fixed: 'cd juegos\ncd minecraft\npwd\n', wrong: 'cd juegos\npwd\n' },
  archivos: {
    broken: 'mkdir web\ncd web\necho "Hola" > index.html\ncat index.html\ncd index.html\n',
    fixed: 'mkdir web\ncd web\necho "Hola, Kodeboom" > index.html\nmkdir img\n',
    wrong: 'mkdir web\ncd web\necho "Hola" > index.html\nmkdir img\n',
  },
  ordenar: {
    broken: 'cd escritorio\nls\nmv foto.png fotos/\nrm viejo\n',
    fixed: 'cd escritorio\nmv foto.png fotos/\nrm basura.txt\nrm -r viejo\nls\n',
    wrong: 'cd escritorio\nmv foto.png fotos/\nrm basura.txt\n',
  },
  init: {
    broken: 'mkdir proyecto\ncd proyecto\ngit status\n',
    fixed: 'mkdir proyecto\ncd proyecto\ngit init\necho "# Proyecto" > README.md\ngit status\n',
    wrong: 'mkdir proyecto\ncd proyecto\ngit init\ngit status\n',
  },
  add: {
    broken: 'cd proyecto\ngit status\ngit add indice.html\ngit status\n',
    fixed: 'cd proyecto\ngit add .\ngit status\n',
    wrong: 'cd proyecto\ngit add index.html\n',
  },
  commit: {
    broken: 'cd proyecto\ngit commit -m "primer commit"\ngit log --oneline\n',
    fixed: 'cd proyecto\ngit add index.html\ngit commit -m "primer commit"\necho "body {}" > estilos.css\ngit add estilos.css\ngit commit -m "añado estilos"\ngit log --oneline\n',
    wrong: 'cd proyecto\ngit add index.html\ngit commit -m "primer commit"\necho "body {}" > estilos.css\n',
  },
  historial: {
    broken: 'cd proyecto\necho "<h1>Kodeboom</h1>" > index.html\ngit diff\ngit comit -am "cambio el título"\n',
    fixed: 'cd proyecto\necho "<h1>Kodeboom</h1>" > index.html\ngit commit -am "cambio el título"\necho "<p>Hola</p>" >> index.html\ngit diff\ngit commit -am "añado saludo"\ngit log --oneline\n',
    wrong: 'cd proyecto\necho "<h1>Kodeboom</h1>" > index.html\ngit commit -am "cambio el título"\n',
  },
  deshacer: {
    broken: 'cd proyecto\necho "ups" > index.html\ngit restore indice.html\n',
    fixed: 'cd proyecto\necho "ups" > index.html\necho "roto" > estilos.css\ngit add estilos.css\ngit restore --staged estilos.css\ngit restore estilos.css\ngit restore index.html\ngit status\n',
    wrong: 'cd proyecto\necho "ups" > index.html\ngit restore index.html\n',
  },
  ramas: {
    broken: 'cd proyecto\ngit branch\ngit switch portada\n',
    fixed: 'cd proyecto\ngit switch -c modo-oscuro\necho "body { background: black; }" > oscuro.css\ngit add oscuro.css\ngit commit -m "modo oscuro"\ngit switch main\ngit branch\n',
    wrong: 'cd proyecto\ngit switch -c modo-oscuro\necho "x" > oscuro.css\ngit add oscuro.css\ngit commit -m "modo oscuro"\n',
  },
  fusionar: {
    broken: 'cd proyecto\ngit switch main\ngit merge modo-oscruo\n',
    fixed: 'cd proyecto\ngit switch main\ngit merge modo-oscuro\ngit branch -d modo-oscuro\ngit branch\n',
    wrong: 'cd proyecto\ngit switch main\ngit merge modo-oscuro\n',
  },
  conflicto: {
    broken: 'cd proyecto\ngit branch\ngit merge rival\n',
    fixed: 'cd proyecto\ngit merge rival\ncat titulo.txt\necho "Web de Boomy y Slime" > titulo.txt\ngit add titulo.txt\ngit commit -m "junto los títulos"\ngit log --oneline\n',
    wrong: 'cd proyecto\ngit merge rival\necho "Web de Boomy y Slime" > titulo.txt\ngit add titulo.txt\n',
  },
  github: {
    broken: 'cd proyecto\ngit remote add origin https://github.com/boomy/mi-wbe.git\ngit push -u origin main\n',
    fixed: 'cd proyecto\ngit remote add origin https://github.com/boomy/mi-web.git\ngit push -u origin main\necho "# Mi web" > README.md\ngit add README.md\ngit commit -m "añado README"\ngit push\n',
    wrong: 'cd proyecto\ngit remote add origin https://github.com/boomy/mi-web.git\ngit push -u origin main\n',
  },
  proyecto: {
    broken: 'mkdir mi-portfolio\ncd mi-portfolio\ngit init\necho "# Mi portfolio" > README.md\ngit remote add origin https://github.com/boomy/portfolio.git\ngit push -u origin main\n',
    fixed: 'mkdir mi-portfolio\ncd mi-portfolio\ngit init\necho "# Mi portfolio" > README.md\ngit add README.md\ngit commit -m "primer commit"\necho "<h1>Boomy</h1>" > index.html\ngit add .\ngit commit -m "añado la portada"\ngit switch -c contacto\necho "<p>boomy@kodeboom.dev</p>" >> index.html\ngit commit -am "añado contacto"\ngit switch main\ngit merge contacto\ngit remote add origin https://github.com/boomy/portfolio.git\ngit push -u origin main\n',
    wrong: 'mkdir mi-portfolio\ncd mi-portfolio\ngit init\necho "# Mi portfolio" > README.md\necho "<h1>Boomy</h1>" > index.html\ngit add .\ngit commit -m "primer commit"\ngit remote add origin https://github.com/boomy/portfolio.git\ngit push -u origin main\n',
  },
};
const ERR_OK = new Set(['conflicto']); // the fix runs through a real conflict on purpose

describe('every level', () => {
  it('has a case and unique ids, 13 levels, last is final', () => {
    expect(LEVELS.length).toBe(13);
    expect(new Set(LEVELS.map((l) => l.id)).size).toBe(13);
    expect(LEVELS.at(-1)!.final).toBe(true);
    LEVELS.forEach((l, i) => expect(l.n).toBe(i + 1));
    for (const l of LEVELS) expect(CASES[l.id], l.id).toBeDefined();
  });

  for (const l of LEVELS) {
    describe(l.id, () => {
      it('starter runs clean and does not already pass the break stage', async () => {
        const r = await runLevel(l, l.starter, 'break');
        if (!l.final) expect(r.error, JSON.stringify(r.error)).toBeUndefined();
        if (!l.final) expect(l.breakIt.pass(r, l.starter)).toBe(false);
      });
      it('starter does not already pass the fix stage', async () => {
        const r = await runLevel(l, l.starter, 'fix');
        expect(l.fixIt.pass(r, l.starter)).toBe(false);
      });
      {
        it('the break edit breaks it the expected way', async () => {
          const c = CASES[l.id].broken;
          const r = await runLevel(l, c, 'break');
          expect(r.error, 'should error').toBeDefined();
          expect(l.breakIt.pass(r, c), friendly(r.error!).kind + ' ' + r.error!.message).toBe(true);
          expect(friendly(r.error!).kind).not.toBe('unknown');
        });
      }
      it('a correct fix passes', async () => {
        const c = CASES[l.id].fixed;
        const r = await runLevel(l, c, 'fix');
        if (!ERR_OK.has(l.id)) expect(r.error, JSON.stringify(r.error)).toBeUndefined();
        expect(l.fixIt.pass(r, c), JSON.stringify(r.logs)).toBe(true);
      });
      if (CASES[l.id].wrong) {
        it('a wrong/hardcoded fix does not pass, and gets a nudge', async () => {
          const c = CASES[l.id].wrong!;
          const r = await runLevel(l, c, 'fix');
          expect(l.fixIt.pass(r, c), JSON.stringify(r)).toBe(false);
          if (!r.error && l.fixIt.nudge) expect(nudgeText(l.fixIt, l.fixIt.nudge(r, c))).toBeTruthy();
        });
      }
    });
  }

});

// Every UI language: same keys as Spanish, same {placeholders}, and every level still
// solvable once its code words are translated (solutions go through the same map).
const ph = (x: string) => (x.match(/\{\w+\}/g) ?? []).sort().join();
for (const { id } of LOCALES) {
  describe(`locale ${id}`, () => {
    const pk = PACKS[id];
    it('has every UI key with the same placeholders', () => {
      const es = PACKS.es.ui as Record<string, unknown>;
      const ui = pk.ui as Record<string, unknown>;
      for (const [k, v] of Object.entries(es)) {
        expect(ui[k], `${id}.ui.${k}`).toBeTruthy();
        if (typeof v === 'string') expect(ph(ui[k] as string), `${id}.ui.${k}`).toBe(ph(v));
      }
    });
    it('has every error text with the same placeholders', () => {
      for (const kind of [...RULES.map((r) => r.kind), 'unknown']) {
        for (const [k, v] of Object.entries(ES_ERRORS[kind])) {
          expect(pk.errors[kind]?.[k], `${id}.errors.${kind}.${k}`).toBeTruthy();
          expect(ph(pk.errors[kind][k]), `${id}.errors.${kind}.${k}`).toBe(ph(v));
        }
      }
    });
    it('has text for every level, nudges included', () => {
      if (!pk.levels) return;
      for (const l of LEVELS) {
        const es = textOf(l);
        const t = pk.levels[l.id];
        expect(t, `${id} ${l.id}`).toBeTruthy();
        expect(t.learn.length, `${id} ${l.id} learn`).toBe(es.learn.length);
        for (const k of ['breakNudges', 'fixNudges'] as const) {
          expect(t[k]?.length ?? 0, `${id} ${l.id} ${k}`).toBe(es[k]?.length ?? 0);
          es[k]?.forEach((n, i) => expect(ph(t[k]![i]), `${id} ${l.id} ${k}[${i}]`).toBe(ph(n)));
        }
        for (const k of ['title', 'tag', 'breakGoal', 'breakWin', 'fixGoal', 'fixWin'] as const) expect(t[k], `${id} ${l.id} ${k}`).toBeTruthy();
      }
    });
    if (id === 'es') return;
    for (const l0 of LEVELS) {
      it(`${l0.id}: starter runs, solutions pass in ${id}`, async () => {
        const l = localizeLevels(pk.levels, pk.code).find((x) => x.id === l0.id)!;
        const r0 = await runLevel(l, l.starter, 'break');
        if (!l.final) expect(r0.error, `${id} ${l.id} starter ${JSON.stringify(r0.error)}`).toBeUndefined();
        if (!l.final) expect(l.breakIt.pass(r0, l.starter)).toBe(false);
        const { broken, fixed, wrong } = CASES[l.id];
        if (broken) {
          const r = await runLevel(l, tok(broken), 'break');
          expect(l.breakIt.pass(r, tok(broken)), `${id} ${l.id} brk ${JSON.stringify(r)}`).toBe(true);
        }
        const rf = await runLevel(l, tok(fixed), 'fix');
        expect(l.fixIt.pass(rf, tok(fixed)), `${id} ${l.id} fix ${JSON.stringify(rf)}`).toBe(true);
        if (wrong) {
          const rw = await runLevel(l, tok(wrong), 'fix');
          expect(l.fixIt.pass(rw, tok(wrong)), `${id} ${l.id} wrong`).toBe(false);
        }
      }, 20_000);
    }
    afterAll(() => setCodeMap({}));
  });
}
