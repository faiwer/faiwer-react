import { waitForIdle } from './core/reconciliation/pendingWork';

/**
 * Waits for fn to finish and for pending renders and effects across all apps,
 * including updates triggered by those effects. Await any other async work
 * inside fn.
 */
export const act = async (fn: () => void | Promise<void>) => {
  await fn();
  await waitForIdle();
};
