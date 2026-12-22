let pending = 0;
const waiters = new Set<() => void>();

// Count work when scheduled, including work scheduled before act() starts.
export const track = (fn: () => void) => {
  ++pending;
  return () => {
    try {
      fn();
    } finally {
      // Any follow-up work scheduled by fn is already counted.
      if (--pending === 0) {
        for (const resolve of waiters) resolve();
        waiters.clear();
      }
    }
  };
};

export const waitForIdle = (): Promise<void> => {
  if (!pending) return Promise.resolve();
  return new Promise((resolve) => waiters.add(resolve));
};
