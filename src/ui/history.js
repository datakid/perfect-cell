export function createHistory(initial, { limit = 100 } = {}) {
  if (!Number.isSafeInteger(limit) || limit < 1) throw new RangeError('Invalid history limit');
  const past = [], future = [];
  let current = initial;
  return {
    get value() {
      return current;
    },
    get canUndo() {
      return past.length > 0;
    },
    get canRedo() {
      return future.length > 0;
    },
    push(next) {
      if (next === current) return current;
      past.push(current);
      if (past.length > limit) past.shift();
      future.length = 0;
      current = next;
      return current;
    },
    undo() {
      if (past.length) {
        future.push(current);
        current = past.pop();
      }
      return current;
    },
    redo() {
      if (future.length) {
        past.push(current);
        current = future.pop();
      }
      return current;
    }
  };
}
