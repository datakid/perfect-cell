import { Budget } from './budget.js';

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
