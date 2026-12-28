import { Component, memo, type RefObject } from '~/index';
import { act } from '~/testing';
import { expectHtml, mount, useRerender, useStateX, wait } from '../helpers';

type Props = { v: number };

describe('memo with a custom isEqual', () => {
  it('skips the render when isEqual returns true', async () => {
    const v = useStateX<number>();
    const Child = memo(
      ({ v }: Props) => v,
      () => true,
    );
    const Parent = () => <Child v={v.use(1)} />;

    const root = mount(<Parent />);
    expectHtml(root).toBe('1');

    await act(() => v.set(2));
    expectHtml(root).toBe('1');
  });

  // It's an intentional difference from React. When `isEqual` returns `true`:
  // - React drops the new props. So the next time `isEqual` is called with the
  //   last *rendered* props. But if the component is rendered for another reason
  //   (e.g., its state was changed), it gets stale props.
  // - We skip the render too, but save the new props. So the component is never
  //   rendered with stale props, but `isEqual` is called with the last
  //   *received* props.
  //
  // It doesn't matter for a proper `isEqual`, one that ignores only the props
  // that don't affect the component. But it does for the comparators with a
  // threshold, like the one below. For 0 -> 6 -> 12:
  // - React compares 0 with 6 (skip), then 0 with 12 (render).
  // - We compare 0 with 6 (skip), then 6 with 12 (skip). So a series of small
  //   changes may never cause a render.
  //
  // To support both we'd have to store the rendered and the received props
  // separately. It's not worth it.
  it('compares the next props with the last received ones', async () => {
    const v = useStateX<number>();
    const isEqual = jest.fn((l: Props, r: Props) => r.v - l.v < 10);
    const Child = memo(({ v }: Props) => v, isEqual);
    const Parent = () => <Child v={v.use(0)} />;

    const root = mount(<Parent />);
    expect(isEqual).not.toHaveBeenCalled();

    await act(() => v.set(6));
    expectHtml(root).toBe('0');
    expect(isEqual).toHaveBeenLastCalledWith({ v: 0 }, { v: 6 });

    await act(() => v.set(12));
    expectHtml(root).toBe('0');
    expect(isEqual).toHaveBeenLastCalledWith({ v: 6 }, { v: 12 });

    await act(() => v.set(30));
    expectHtml(root).toBe('30');
    expect(isEqual).toHaveBeenLastCalledWith({ v: 12 }, { v: 30 });
  });

  it('replaces the shallow check, but not for the same JSX element', async () => {
    let rerender: () => void;
    const onRender = jest.fn();
    const isEqual = jest.fn(() => false);
    const Child = memo(({ name }: { name: string }) => {
      onRender(name);
      return name;
    }, isEqual);

    const sameElement = <Child name="same" />;
    const Parent = () => {
      rerender = useRerender();
      return (
        <>
          {sameElement}
          <Child name="new" />
        </>
      );
    };

    mount(<Parent />);
    expect(onRender.mock.calls).toEqual([['same'], ['new']]);

    await act(() => rerender());
    expect(onRender.mock.calls).toEqual([['same'], ['new'], ['new']]);
    expect(isEqual).toHaveBeenCalledTimes(1);
  });

  it('never renders with stale props', async () => {
    const v = useStateX<number>();
    const state = useStateX<string>();
    const Child = memo(
      ({ v }: Props) => `${v}:${state.use('a')}`,
      () => true,
    );
    const Parent = () => <Child v={v.use(1)} />;

    const root = mount(<Parent />);
    expectHtml(root).toBe('1:a');

    // The props and the state are changed together.
    await act(() => {
      v.set(2);
      state.set('b');
    });
    expectHtml(root).toBe('2:b');

    // The props are changed first (the render is skipped), the state later.
    await act(() => v.set(3));
    expectHtml(root).toBe('2:b');
    await act(() => state.set('c'));
    expectHtml(root).toBe('3:c');
  });

  it('rerenders when the ref is changed even if isEqual returns true', async () => {
    type RefProps = Props & { ref: RefObject<unknown> };
    const ref1: RefObject<unknown> = { current: null };
    const ref2: RefObject<unknown> = { current: null };

    const props = useStateX<RefProps>();
    const Child = memo(
      ({ v }: RefProps) => v,
      () => true,
    );
    const Parent = () => <Child {...props.use({ v: 1, ref: ref1 })} />;

    const root = mount(<Parent />);
    expectHtml(root).toBe('1');

    await act(() => props.set({ v: 2, ref: ref1 }));
    expectHtml(root).toBe('1');

    await act(() => props.set({ v: 3, ref: ref2 }));
    expectHtml(root).toBe('3');
  });

  it("doesn't affect the original component", async () => {
    const v = useStateX<number>();
    const Child = ({ v }: Props) => <i>{v}</i>;
    const Never = memo(Child, () => true);
    const Always = memo(Child, () => false);
    const Parent = () => {
      const value = v.use(1);
      return (
        <>
          <Child v={value} />
          <Never v={value} />
          <Always v={value} />
        </>
      );
    };

    const root = mount(<Parent />);
    expectHtml(root).toBe('<i>1</i><i>1</i><i>1</i>');

    await act(() => v.set(2));
    expectHtml(root).toBe('<i>2</i><i>1</i><i>2</i>');
  });

  it('supports class components', async () => {
    const v = useStateX<number>();
    class Child extends Component<Props> {
      render() {
        return this.props.v;
      }
    }
    const Memo = memo(Child, (l: Props, r: Props) => r.v - l.v < 10);
    const Parent = () => <Memo v={v.use(0)} />;

    const root = mount(<Parent />);
    expectHtml(root).toBe('0');

    // Can't use `await act()` because class components always have effects.
    v.set(6);
    await wait(5);
    expectHtml(root).toBe('0');

    v.set(20);
    await wait(5);
    expectHtml(root).toBe('20');
  });
});
