import {
  getCurrentApp,
  getCurrentComponentFiber,
  getNextFiberState,
  isFirstFiberRender,
  registerStateItem,
} from '~/core/components';
import {
  type HookStateItem,
  type HookDeps,
  type ComponentFiberNode,
  type UseEffectItem,
  type UseMemoItem,
} from '../types';
import { ReactError } from 'faiwer-react/core/reconciliation/errors/ReactError';

/**
 * We could save the given deps as is, but this version allows to avoid memory
 * leaks by means of using WeakRefs for object-based dependencies.
 */
export const saveDeps = (deps: unknown[]): HookDeps => {
  return deps.map((dep) =>
    typeof dep === 'object' && dep ? new WeakRef(dep) : dep,
  );
};

/**
 * Returns `false` if some of the deps were changed.
 * Note: it compares deps shallowly.
 */
export const checkDeps = (
  saved: unknown[] | null,
  deps: unknown[],
): boolean => {
  return (
    saved?.length === deps.length &&
    saved.every((s, idx) =>
      s instanceof WeakRef
        ? !!deps[idx] && s.deref() === deps[idx]
        : s === deps[idx],
    )
  );
};

/**
 * Reports (once per hook) deps that have a different size than in the previous
 * render, or that were given only in one of the two renders. Works only in the
 * test mode.
 */
export const warnIfInconsistentDeps = (
  item: UseEffectItem | UseMemoItem,
  deps: unknown[] | undefined,
): void => {
  if (item.depsWarned || item.deps?.length === deps?.length) return;

  const app = getCurrentApp();
  if (!app.testMode) return;

  item.depsWarned = true;
  const { name } = getCurrentComponentFiber().component;
  const format = (size: number | undefined) => size ?? 'no deps';
  app.log(
    `The deps of a hook (type: ${item.type}) in <${name || 'Unknown'}/> must have the same size in every render. Previous: ${format(item.deps?.length)}, current: ${format(deps?.length)}`,
  );
};

/**
 * Returns the current hook state for 2nd+ renders and runs the given fn to
 * create the initial hook state during the 1st render.
 */
export const getNextHookOrCreate = <T extends { type: HookStateItem['type'] }>(
  type: HookStateItem['type'],
  fn: (fiber: ComponentFiberNode) => T,
): T => {
  const firstRender = isFirstFiberRender();
  const fiber = getCurrentComponentFiber();

  if (!Array.isArray(fiber.data.hooks)) {
    throw new ReactError(fiber, `Hooks cannot be used outside of components`);
  }

  if (firstRender) {
    const item: T = fn(fiber);
    registerStateItem(item);
    return item;
  }

  const item = firstRender ? fiber.data.hooks.at(-1)! : getNextFiberState();
  if (item.type !== type) {
    throw new ReactError(
      fiber,
      `The hook order is violated. Expected: ${type}, got: ${item.type}`,
    );
  }

  return item as unknown as T;
};
