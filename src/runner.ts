// Page side of the terminal: runs the script right here (no worker needed: no user JS ever runs,
// only our own shell and isomorphic-git on an in-memory file system).
import { runScript, type LogLine, type RunResult, type Setup } from './shell';
export type { LogLine, RunResult } from './shell';

export interface RunOpts {
  code: string;
  setup?: Setup;
  onLog?: (l: LogLine) => void;
}
export type RunnerState = 'loading' | 'ready' | 'busy' | 'failed';

export class Runner {
  onState: (s: RunnerState) => void = () => {};
  async warm(): Promise<void> { this.onState('ready'); }
  async run(o: RunOpts): Promise<RunResult> {
    this.onState('busy');
    try {
      const r = await runScript(o.code, o.setup);
      for (const l of r.logs) o.onLog?.(l);
      return r;
    } finally { this.onState('ready'); }
  }
}
