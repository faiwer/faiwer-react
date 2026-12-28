import type { FiberNode, UnknownProps } from 'faiwer-react/types';

/**
 * Returns false when `r` !== `l` and requires updating. This doesn't involve
 * any `children` checks.
 */
export const areFiberPropsEq = (l: FiberNode, r: FiberNode): boolean => {
  if (l.ref !== r.ref) {
    return false;
  }

  if (l.type === 'component' && l.component.isEqual) {
    return (
      // The same props object is always equal to itself, so `isEqual` isn't
      // called, even if it'd return `false`. Questionable, but upstream React
      // does the same.
      l.props === r.props ||
      // Components receive `ref` as a prop. Like in React, its change can't be
      // ignored by `isEqual`.
      (l.props.ref === (r.props as UnknownProps).ref &&
        l.component.isEqual(l.props, r.props))
    );
  }

  const lProps = (l.props ?? EMPTY) as UnknownProps;
  const rProps = (r.props ?? EMPTY) as UnknownProps;
  const lPropKeys = Object.keys(lProps);
  if (lPropKeys.length !== Object.keys(rProps).length) {
    return false;
  }

  return lPropKeys.every((k) => lProps[k] === rProps[k]);
};

const EMPTY = {};
