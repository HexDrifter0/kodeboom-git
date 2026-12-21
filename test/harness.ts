// Runs a level's script in the same shell + isomorphic-git as the page.
import { runScript, type RunResult } from '../src/shell';
import type { Level } from '../src/levels';

export async function runLevel(level: Level, code: string, _stage: 'break' | 'fix'): Promise<RunResult> {
  return runScript(code, level.setup);
}
