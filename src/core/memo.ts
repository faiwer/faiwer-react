import type { ComponentProps, ReactComponent } from 'faiwer-react/types';
import { convertClassComponentToFC, isComponentClass } from './classComponent';

/** Like `ComponentProps`, but supports class components too. */
type PropsOf<T> = T extends new (props: infer Props) => unknown
  ? Props
  : ComponentProps<T>;

/**
 * Components are already memoized by default, so without a custom `isEqual` it
 * returns the given component as is.
 */
export function memo<T>(
  Comp: T,
  isEqual?: ((prevProps: PropsOf<T>, nextProps: PropsOf<T>) => boolean) | null,
): T {
  if (!isEqual) return Comp;

  const Source = Comp as ReactComponent;
  const render = isComponentClass(Comp)
    ? convertClassComponentToFC(Comp)
    : Source;

  // `Comp` can be also used without `memo` or with another `isEqual`. Thus, it
  // must not be mutated.
  const Memo: ReactComponent = (props) => render(props);
  Memo.displayName = Source.displayName ?? Source.name;
  Memo.isEqual = isEqual as ReactComponent['isEqual'];

  return Memo as T;
}
