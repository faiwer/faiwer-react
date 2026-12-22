import { containerSym, type App } from 'faiwer-react/types';
import { reactRender } from './render';
import { runEffects } from './effects';
import { track } from './pendingWork';
import { traverseFiberTree } from '../actions/helpers';

/**
 * A stage that happens after we've applied all necessary DOM and fiber changes
 * in applyActions (the "commit" phase). In this stage we:
 * - run all kinds of effects
 * - when needed, schedule another render cycle (if effects updated component
 *   state)
 * - or move the app to the idle stage
 */
export function postCommit(app: App, depth: number) {
  app.preact?.api.afterRender();

  if (app.testMode) {
    traverseFiberTree(app.root, (fiber) => {
      if (fiber.element !== containerSym) {
        fiber.element!.__fiber = fiber;
      }
    });
  }

  runEffects(app, 'afterActions');
  app.tempContext.clear();

  // Run "ref" and "layout" effects. They must be run in the same microtask
  // queue as the commit phase.
  if (
    app.effects.layoutUnmount.length > 0 ||
    app.effects.layoutMount.length > 0 ||
    app.effects.refsUnmount.length > 0 ||
    app.effects.domRefsMount.length > 0 ||
    app.effects.imperativeHandlesUnmount.length > 0 ||
    app.effects.imperativeHandlesMount.length > 0
  ) {
    app.state = 'refEffects';
    runEffects(app, 'refsUnmount');
    runEffects(app, 'domRefsMount');
    runEffects(app, 'imperativeHandlesUnmount');
    runEffects(app, 'imperativeHandlesMount');

    app.state = 'layoutEffects';
    runEffects(app, 'layoutUnmount');
    runEffects(app, 'layoutMount');

    if (!app.invalidatedComponents.isEmpty()) {
      // 1+ component was invalidated in an effect
      if (
        app.effects.normalUnmount.length > 0 ||
        app.effects.normalMount.length > 0
      ) {
        // Layout effect component invalidations should be applied within the
        // same microtask queue, so we need to run the scheduled normal effects
        // right away.
        app.state = 'effects';
        runNormalEffects(app);
      }

      app.state = 'scheduled';
      queueMicrotask(track(() => reactRender(app, depth + 1)));
      return;
    }
  }

  if (
    app.effects.normalUnmount.length === 0 &&
    app.effects.normalMount.length === 0
  ) {
    app.state = 'idle';
    return;
  }

  app.state = 'effects';
  setTimeout(
    track(() => {
      if (app.state === 'killed') {
        // The app was .unmount()ed in the meantime. Not the best flow, but better
        // than running effects on the dead app.
        return;
      }

      runNormalEffects(app);

      if (!app.invalidatedComponents.isEmpty()) {
        app.state = 'scheduled';
        setTimeout(
          track(() => reactRender(app)),
          0,
        );
        return;
      }

      app.state = 'idle';
    }),
    0,
  );
}

const runNormalEffects = (app: App): void => {
  while (
    app.effects.normalUnmount.length > 0 ||
    app.effects.normalMount.length > 0
  ) {
    runEffects(app, 'normalUnmount');
    runEffects(app, 'normalMount');
  }
};
