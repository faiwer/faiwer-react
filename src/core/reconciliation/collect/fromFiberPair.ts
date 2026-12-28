import type {
  App,
  ContextFiberNode,
  FiberNode,
  TagAttrValue,
  TagFiberNode,
  UnknownProps,
} from 'faiwer-react/types';
import type { Action, SetRefAction } from 'faiwer-react/types/actions';
import { collectActionsFromChildrenPair } from './fromChildrenPair';
import { areFiberPropsEq } from '../compare/areFiberPropsEq';
import { isFiberDead } from '../fibers';
import { ReactError } from '../errors/ReactError';

/**
 * `l` and `r` are the same node, but `r` may have some updates. This method
 * collects a list of actions that must be applied to convert `l` to `r`.
 * This doesn't include removing or replacing the existing `l` node.
 */
export const collectActionsFromFiberPair = (
  app: App,
  l: FiberNode,
  r: FiberNode,
): ReactError | Action[] => {
  const actions: Action[] = [];
  const eqProps = areFiberPropsEq(l, r);

  // Check if <context.Provider/>.value changed
  if (l.role === 'context') {
    const rr = r as ContextFiberNode;
    if (l.props.value !== rr.props.value) {
      invalidateContextValue(app, l, rr);
    }
  }

  if (l.type === 'tag' || l.type === 'fragment') {
    const childrenActionsX = collectActionsFromChildrenPair(l, r.children);
    // Tags & fragments cannot be error boundaries. Pass it through.
    if (childrenActionsX instanceof ReactError) return childrenActionsX;
    actions.push(...childrenActionsX);
  }

  if (
    eqProps &&
    // Component may have the same props, but changed internal state
    !app.invalidatedComponents.has(l)
  ) {
    // Custom `isEqual` could ignore some changes in the props. Skip the render,
    // but save the new props. Otherwise the next render will use stale ones.
    if (l.type === 'component' && l.component.isEqual && l.props !== r.props) {
      actions.push({
        type: 'SetProps', // just l.props = r.props
        fiber: l,
        props: r.props as UnknownProps,
      });
    }
    return actions; // No other updates needed.
  }

  // Everything below assume changes in props
  switch (r.type) {
    case 'text':
      actions.push({
        type: 'SetText',
        fiber: l,
        text: r.props.text, // It's the only TextFiberNode props
      });
      break;

    case 'tag':
      actions.push({
        type: 'SetProps', // just l.props = r.props
        fiber: l,
        props: r.props as UnknownProps,
      });
      actions.push(
        ...collectActionsFromTagAttrs(l as TagFiberNode, r as TagFiberNode),
      );
      break;

    case 'component':
      // Equal props mean that the component is already in the queue (e.g., its
      // state was changed). Custom `isEqual` could ignore some changes in the
      // props, but since the component is rendered anyway, use the new ones.
      // Unlike this, React would render it with the stale props.
      if (!eqProps || r.component.isEqual) {
        // Run the component with the new props.
        app.invalidatedComponents.add(l, r.props);
        actions.push({
          type: 'SetProps', // just l.props = r.props
          fiber: l,
          props: r.props,
        });
      }
      break;

    case 'fragment': {
      if (r.role === 'context') {
        actions.push({
          type: 'SetProps',
          fiber: l,
          props: r.props,
        });
        break;
      }

      throw new Error(`Unsupported fragment props format. Role: ${l.role}`);
    }

    default:
      throw new Error(`${l.type} is not supported in updateActions`);
  }

  return actions;
};

/**
 * Returns a list of actions needed to sync `r` & `l` tag attributes, refs, and
 * event handlers.
 */
const collectActionsFromTagAttrs = (
  l: TagFiberNode,
  r: TagFiberNode,
): Action[] => {
  const actions: Action[] = [];
  const lProps = l.props;
  const rProps = r.props;

  for (const [k, rv] of Object.entries(rProps)) {
    const lv = lProps[k];

    if (lv !== rv) {
      actions.push({
        type: 'SetAttr',
        fiber: l,
        name: k,
        value: rv as TagAttrValue,
      });
    }
  }

  for (const k of Object.keys(lProps)) {
    if (!(k in rProps)) {
      actions.push({
        type: 'SetAttr',
        fiber: l,
        name: k,
        value: undefined,
      });
    }
  }

  if (l.ref !== r.ref) {
    actions.push({
      type: 'SetRef',
      fiber: l,
      ref: r.ref as SetRefAction['ref'],
    });
  }

  return actions;
};

/**
 * The given context provider got an update for its `value` prop. We have to
 * traverse through all of its context consumers and invalidate them.
 */
const invalidateContextValue = (
  app: App,
  l: ContextFiberNode,
  r: ContextFiberNode,
) => {
  // When we render child components we can't reach `r.fiber.props`, while
  // `l.fiber.props` are obsolete until we call `SetProps` later in
  // `applyActions`. Therefore, save it in temporary storage.
  app.tempContext.set(l.id, r.props.value);
  // Since we can't guarantee that all provider-consumers will be invalidated
  // naturally, we must invalidate them manually:
  for (const childCompFiber of l.data.consumers) {
    if (isFiberDead(childCompFiber)) {
      throw new Error(`Can't invalidate a dead context consumer`);
    }
    app.invalidatedComponents.add(childCompFiber, null);
  }
};
