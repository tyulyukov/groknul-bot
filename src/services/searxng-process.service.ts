import { spawn, type ChildProcess } from 'node:child_process';
import logger from '../common/logger.js';

const START_TIMEOUT_MS = 45_000;
const IDLE_STOP_MS = 3 * 60_000;

export class SearxngProcess {
  private child: ChildProcess | null = null;
  private ready: Promise<void> | null = null;
  private exited: Promise<void> = Promise.resolve();
  private idleTimer: ReturnType<typeof setTimeout> | undefined;

  constructor(
    private readonly baseUrl: string,
    private readonly command: string,
    private readonly args: string[],
  ) {}

  async ensureRunning(): Promise<void> {
    clearTimeout(this.idleTimer);
    this.idleTimer = setTimeout(() => this.stop(), IDLE_STOP_MS);
    this.idleTimer.unref();

    if (!this.ready) {
      const ready = this.start().catch((error) => {
        if (this.ready === ready) this.stop();
        throw error;
      });
      this.ready = ready;
    }
    await this.ready;
  }

  stop(): void {
    clearTimeout(this.idleTimer);
    this.child?.kill('SIGKILL');
    this.child = null;
    this.ready = null;
  }

  private async start(): Promise<void> {
    await this.exited;
    const startedAt = Date.now();
    const child = spawn(this.command, this.args, { stdio: 'inherit' });
    this.child = child;
    this.exited = new Promise((resolve) => {
      child.once('error', () => resolve());
      child.once('exit', () => resolve());
    });

    let failure: string | undefined;
    const onEnd = (reason: string) => {
      failure = reason;
      if (this.child === child) this.stop();
    };
    child.once('error', (error) => onEnd(error.message));
    child.once('exit', (code) => onEnd(`exited with code ${code}`));

    while (Date.now() - startedAt < START_TIMEOUT_MS) {
      if (failure) throw new Error(`SearXNG ${failure}`);
      const healthy = await fetch(new URL('/healthz', this.baseUrl), {
        signal: AbortSignal.timeout(1_000),
      }).then(
        (response) => response.ok,
        () => false,
      );
      if (healthy) {
        logger.info({ startupMs: Date.now() - startedAt }, 'SearXNG started');
        return;
      }
      await new Promise((resolve) => setTimeout(resolve, 200));
    }
    throw new Error('SearXNG did not become healthy in time');
  }
}
