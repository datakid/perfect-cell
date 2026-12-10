export const PROGRESS_STEP = 4194304;

export class Budget {
  constructor(cap = Infinity, onProgress = null, parent = null) {
    if (typeof cap !== 'number' || Number.isNaN(cap) || cap < 0) throw new RangeError('budget cap must be a number from 0 up');
    this.cap = cap;
    this.work = 0;
    this.onProgress = onProgress;
    this.parent = parent;
    this.mark = 0;
  }

  get remaining() {
    return Math.max(0, this.cap - this.work);
  }

  get exhausted() {
    return this.work >= this.cap;
  }

  charge(units) {
    if (!Number.isFinite(units) || units < 0) throw new RangeError('work must be a finite number from 0 up');
    this.work += units;
    if (this.parent) this.parent.charge(units);
    this.tick();
    return !this.exhausted;
  }

  tick() {
    if (!this.onProgress) return;
    const step = Math.floor(this.work / PROGRESS_STEP);
    if (step > this.mark) {
      this.mark = step;
      this.onProgress(this.work);
    }
  }

  child(cap = Infinity) {
    return new Budget(Math.min(cap, this.remaining), null, this);
  }
}

let active = null;

export function useBudget(budget) {
  const previous = active;
  active = budget;
  return previous;
}

export function withBudget(budget, fn) {
  const previous = useBudget(budget);
  try {
    return fn();
  } finally {
    active = previous;
  }
}

export function metering() {
  return active !== null;
}

export function charge(units) {
  if (active !== null) active.charge(units);
}

export function meterWork(R, onProgress) {
  const meter = new Budget(Infinity, onProgress);
  Object.defineProperty(R, 'work', {
    enumerable: true,
    get: () => meter.work,
    set: v => {
      const added = v - meter.work;
      if (added > 0 && Number.isFinite(added)) meter.charge(added);
      else meter.work = v;
    }
  });
}
