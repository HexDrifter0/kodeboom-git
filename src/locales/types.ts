import type { ErrPack } from '../errors';
import type { LevelsPack } from '../levels';

export interface UiPack {
  skip: string; home: string; progress: string; statDone: string; statCrashes: string; statXp: string; levels: string; theme: string; themeMenu: string; langMenu: string;
  saveNote: string; export: string; import: string; level: string; levelUpper: string; final: string; locked: string;
  phases: string; tabBreak: string; tabFix: string; yourCode: string; run: string; reset: string; preview: string; console: string;
  line: string; nextFix: string; nextLevel: string; toRoadmap: string; almost: string; nudgeBreak: string; nudgeFix: string;
  bFirst: string; b25: string; bLoop: string; bFinal: string; bAll: string;
  userTypes: string; pyLoading: string; pyBusy: string; pyFailed: string; pyReady: string;
  resetConfirm: string; badFile: string; loaded: string; fileName: string;
  themes: Record<'system' | 'papel' | 'noche' | 'menta' | 'matrix' | 'uva' | 'chicle' | 'oceano', string>;
  [extra: string]: unknown;
}

export interface CoursePack {
  meta: { title: string; description: string };
  ui: UiPack;
  errors: ErrPack;
  levels: LevelsPack | null; // null = use the Spanish source text
  code: Record<string, string>; // Spanish code word -> this language
}
