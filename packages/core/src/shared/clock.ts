export const MS_PER_DAY = 86_400_000;

/** Injected time source (epoch milliseconds) so everything stays testable and deterministic. */
export interface Clock {
  now(): number;
}

export const systemClock: Clock = { now: () => Date.now() };

export class ManualClock implements Clock {
  constructor(private time: number) {}

  now(): number {
    return this.time;
  }

  set(time: number): void {
    this.time = time;
  }

  advance(ms: number): void {
    this.time += ms;
  }
}

/** UTC day number, used for day-bucketed statistics. */
export function dayIndex(timestamp: number): number {
  return Math.floor(timestamp / MS_PER_DAY);
}
