import { expectHtml, expectHtmlFull, mount, wait, waitFor } from '../helpers';
import { ReactComponent, useState } from 'faiwer-react';
import type {
  HMRFamily,
  RAppRoot,
  RDevToolsHook,
  RRenderer,
} from 'faiwer-react/core/devTools/types';
import { act } from 'faiwer-react/testing';

describe('HMR', () => {
  const onCommitFiberRoot = jest.fn();
  const inject = jest.fn().mockImplementation(() => 1);
  const map = new Map<ReactComponent<any>, HMRFamily>();
  const internalRoot = null as unknown as RAppRoot;
  const renderers = new Map<number, RRenderer>();

  const refreshHandler = (comp: ReactComponent): null | HMRFamily =>
    map.get(comp) ?? null;

  beforeEach(() => {
    map.clear();
    renderers.clear();

    (
      window as unknown as {
        __REACT_DEVTOOLS_GLOBAL_HOOK__: Partial<RDevToolsHook>;
      }
    ).__REACT_DEVTOOLS_GLOBAL_HOOK__ = {
      renderers,
      inject,
      onCommitFiberRoot,
    };
  });

  it('App calls inject() on start up', () => {
    mount(42);
    expect(inject.mock.calls).toEqual([
      [
        expect.objectContaining({
          setRefreshHandler: expect.any(Function),
          scheduleRefresh: expect.any(Function),
        }),
      ],
    ]);
    expect([...renderers]).toEqual([[1, inject.mock.calls[0][0]]]);
  });

  // The refresh runtime ignores roots that have an `alternate` but no
  // `memoizedState.element`.
  it('Reports commits in a way that registers the root as mounted', async () => {
    await wait(); // Let the commits of the previous tests be reported.
    onCommitFiberRoot.mockClear();

    let setState: (v: number) => void;
    const Comp = () => {
      const [state, set] = useState(1);
      setState = set;
      return state;
    };
    const root = mount(<Comp />);
    await waitFor(() => expect(onCommitFiberRoot).toHaveBeenCalledTimes(1));

    await act(() => setState(2));
    expectHtmlFull(root).toBe('2');
    await waitFor(() => expect(onCommitFiberRoot).toHaveBeenCalledTimes(2));

    for (const [id, appRoot] of onCommitFiberRoot.mock.calls) {
      expect(id).toBe(1);
      expect(appRoot.current.alternate).toBeNull();
    }
  });

  it('HMR updates a component', async () => {
    const SimpleV1 = () => 42;
    const root = mount(<SimpleV1 />);

    const SimpleV2 = () => 21;
    const family: HMRFamily = { current: SimpleV2 };
    for (const Comp of [SimpleV1, SimpleV2]) map.set(Comp, family);
    const renderer = renderers.get(1)!;
    renderer.setRefreshHandler!(refreshHandler);

    await act(() => {
      renderer.scheduleRefresh!(internalRoot, {
        staleFamilies: new Set(),
        updatedFamilies: new Set([family]),
      });
    });
    expectHtmlFull(root).toBe('21');
  });

  it('HMR updates multiple components', async () => {
    const V1 = ({ v }: { v: number }) => v ** 2;
    const root = mount([1, 2, 3].map((v) => <V1 v={v} />));
    expectHtmlFull(root).toBe(`1` + `4` + `9`);

    const V2 = ({ v }: { v: number }) => v + 30;
    const family: HMRFamily = { current: V2 };
    for (const Comp of [V1, V2]) map.set(Comp, family);
    const renderer = renderers.get(1)!;
    renderer.setRefreshHandler!(refreshHandler);

    await act(() => {
      renderer.scheduleRefresh!(internalRoot, {
        staleFamilies: new Set(),
        updatedFamilies: new Set([family]),
      });
    });
    expectHtmlFull(root).toBe('31' + `32` + `33`);
  });

  for (const mode of ['wrapped', 'sub-root']) {
    it(`HMR remounts components. mode=${mode}`, async () => {
      const V1 = ({ v }: { v: number }) => v ** 2;
      const Parent = () => [1, 2, 3].map((v) => <V1 v={v} />);
      const root = mount(mode === 'sub-root' ? Parent() : <Parent />);
      expectHtmlFull(root).toBe(`1` + `4` + `9`);

      const V2 = ({ v }: { v: number }) => v + useState(30)[0];
      const family: HMRFamily = { current: V2 };
      for (const Comp of [V1, V2]) map.set(Comp, family);
      const renderer = renderers.get(1)!;
      renderer.setRefreshHandler!(refreshHandler);

      await act(() => {
        renderer.scheduleRefresh!(internalRoot, {
          updatedFamilies: new Set(),
          staleFamilies: new Set([family]),
        });
      });
      expectHtmlFull(root).toBe('31' + `32` + `33`);
    });
  }

  /** Mimics how the refresh runtime applies an edit that keeps the hooks. */
  const edit = async (
    family: HMRFamily,
    next: ReactComponent<any>,
  ): Promise<void> => {
    map.set(family.current, family);
    map.set(next, family);
    family.current = next;

    const renderer = renderers.get(1)!;
    renderer.setRefreshHandler!(refreshHandler);
    await act(() => {
      renderer.scheduleRefresh!(internalRoot, {
        staleFamilies: new Set(),
        updatedFamilies: new Set([family]),
      });
    });
  };

  const createModalApp = () => {
    const api = {
      setOpen: (_: boolean): void => {},
      setCount: (_: number): void => {},
    };
    const createModal = (version: string) => () => {
      const [count, setCount] = useState(0);
      api.setCount = setCount;
      return `${version}:${count}`;
    };
    const ModalV1 = createModal('v1');
    const Page = () => {
      const [open, setOpen] = useState(false);
      api.setOpen = setOpen;
      return <div>{open ? <ModalV1 /> : 'closed'}</div>;
    };
    const family: HMRFamily = { current: ModalV1 };
    return Object.assign(api, { createModal, family, root: mount(<Page />) });
  };

  it('A component edited while unmounted mounts with the new version', async () => {
    const app = createModalApp();
    expectHtml(app.root).toBe('<div>closed</div>');

    await edit(app.family, app.createModal('v2'));
    await act(() => app.setOpen(true));
    expectHtml(app.root).toBe('<div>v2:0</div>');
  });

  it('A component edited again after unmounting mounts with the latest version', async () => {
    const app = createModalApp();
    await act(() => app.setOpen(true));
    await edit(app.family, app.createModal('v2'));
    expectHtml(app.root).toBe('<div>v2:0</div>');

    await act(() => app.setOpen(false));
    await edit(app.family, app.createModal('v3'));
    await act(() => app.setOpen(true));
    expectHtml(app.root).toBe('<div>v3:0</div>');
  });

  it('An edit that keeps the hooks preserves the state', async () => {
    const app = createModalApp();
    await act(() => app.setOpen(true));
    await act(() => app.setCount(5));
    await edit(app.family, app.createModal('v2'));
    expectHtml(app.root).toBe('<div>v2:5</div>');
    await edit(app.family, app.createModal('v3'));
    expectHtml(app.root).toBe('<div>v3:5</div>');
  });

  it('An app mounted after an edit uses the new version', async () => {
    const V1 = () => 'v1';
    const family: HMRFamily = { current: V1 };
    mount(<V1 />);
    await edit(family, () => 'v2');

    expectHtml(mount(<V1 />)).toBe('v2');
  });

  it('Reports the first commit of every app', async () => {
    await wait();
    onCommitFiberRoot.mockClear();

    mount(1);
    mount(2);
    await wait(5);

    const appRoots = onCommitFiberRoot.mock.calls.map(([, appRoot]) => appRoot);
    expect(new Set(appRoots).size).toBe(2);
  });
});
