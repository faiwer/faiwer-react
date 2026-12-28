// oxlint-disable no-this-alias
import {
  Component,
  createContext,
  createElement,
  type RefObject,
  type UnknownProps,
} from 'faiwer-react';
import { expectHtml, mount, useStateX, wait, waitFor } from '../helpers';
import type { ComponentClass } from 'faiwer-react/core/classComponent';

describe('Class components', () => {
  it('renders a class component', () => {
    class User extends Component {
      render() {
        return <div>I am a class component</div>;
      }
    }

    const root = mount(<User />);
    expectHtml(root).toBe('<div>I am a class component</div>');
  });

  it('supports props', () => {
    class User extends Component<{ name: string }> {
      render() {
        return <div>I am {this.props.name}</div>;
      }
    }

    const root = mount(<User name="legacy" />);
    expectHtml(root).toBe('<div>I am legacy</div>');
  });

  it('supports initial state', () => {
    class User extends Component<{}, { name: string }> {
      state = { name: 'legacy' };
      render() {
        return <div>I am {this.state.name}</div>;
      }
    }

    const root = mount(<User />);
    expectHtml(root).toBe('<div>I am legacy</div>');
  });

  const genWithRef = <Props extends UnknownProps, State extends UnknownProps>(
    initialState: State,
    Source: ComponentClass<Props, State>,
  ): [RefObject<Component<Props, State>>, ComponentClass<Props, State>] => {
    let ref: RefObject<Component<Props, State>> = {
      current: null as unknown as Component<Props, State>,
    };

    class WithRef extends Source {
      constructor(props: Props) {
        super(props);
        ref.current = this;
      }

      state = initialState;
    }

    return [ref, WithRef] as const;
  };

  it('can change the state', async () => {
    const [ref, User] = genWithRef(
      { name: 'legacy' },
      class User extends Component<{}, { name: string }> {
        render() {
          return <div>I am {this.state.name}</div>;
        }
      },
    );

    const root = mount(<User />);
    expectHtml(root).toBe('<div>I am legacy</div>');

    ref.current.setState({ name: 'a component' });
    // Can't use `await act()` because this pseudo class component always has effects.
    await waitFor(() => {
      expectHtml(root).toBe('<div>I am a component</div>');
    });
  });

  it('supports partial updates', async () => {
    const [ref, User] = genWithRef(
      { name: 'Legacy', age: 20 },
      class User extends Component<{}, { name: string; age: number }> {
        render() {
          return (
            <div>
              I am {this.state.name}, I'm {this.state.age} years old
            </div>
          );
        }
      },
    );

    const root = mount(<User />);
    expectHtml(root).toBe(`<div>I am Legacy, I'm 20 years old</div>`);

    ref.current.setState({ name: 'Erika' });
    await waitFor(() => {
      expectHtml(root).toBe(`<div>I am Erika, I'm 20 years old</div>`);
    });
  });

  it(`handles new props`, async () => {
    class User extends Component<{ age: number }> {
      render() {
        return <div>I'm {this.props.age} years old</div>;
      }
    }

    const age = useStateX<number>();
    const Wrapper = () => {
      return <User age={age.use(75)} />;
    };

    const root = mount(<Wrapper />);
    expectHtml(root).toBe(`<div>I'm 75 years old</div>`);

    age.set(34);
    await waitFor(() => {
      expectHtml(root).toBe(`<div>I'm 34 years old</div>`);
    });
  });

  it('supports defaultProps', () => {
    type Props = { age: number; name: string };
    class User extends Component<Props> {
      static defaultProps = { age: 21 };

      constructor(props: Props) {
        super(props);
        expect(props.age).toBe(21);
      }

      render(): JSX.Element {
        return (
          <div>
            {this.props.name}, age: {this.props.age}
          </div>
        );
      }
    }
    const root = mount(<User name="Peter" />);
    expectHtml(root).toBe(`<div>Peter, age: 21</div>`);
  });

  it('applies defaultProps to undefined, but not to null', async () => {
    type Props = { age?: number | null };
    const onConstruct = jest.fn();

    class User extends Component<Props> {
      static defaultProps = { age: 21 };

      constructor(props: Props) {
        super(props);
        onConstruct(props.age);
      }

      render() {
        return String(this.props.age);
      }
    }

    const age = useStateX<number | null | undefined>();
    const Wrapper = () => <User age={age.use(undefined)} />;

    const root = mount(<Wrapper />);
    expect(onConstruct).toHaveBeenCalledWith(21);
    expectHtml(root).toBe('21');

    age.set(null);
    await waitFor(() => expectHtml(root).toBe('null'));

    age.set(55);
    await waitFor(() => expectHtml(root).toBe('55'));

    age.set(undefined);
    await waitFor(() => expectHtml(root).toBe('21'));
  });

  it('passes props with defaultProps to getDerivedStateFromProps', () => {
    type Props = { age?: number };
    type State = { ageNextYear: number };

    class User extends Component<Props, State> {
      static defaultProps = { age: 21 };
      state: State = { ageNextYear: -1 };

      static getDerivedStateFromProps(props: { age: number }): State {
        return { ageNextYear: props.age + 1 };
      }

      render() {
        return this.state.ageNextYear;
      }
    }

    expectHtml(mount(<User />)).toBe('22');
  });

  it('runs componentDidMount', async () => {
    const onMount = jest.fn();
    class User extends Component {
      componentDidMount(): void {
        onMount();
      }
      render() {
        return null;
      }
    }

    mount(<User />);
    expect(onMount).toHaveBeenCalledTimes(1);
  });

  it('runs componentWillUnmount', async () => {
    const onUnmount = jest.fn();
    class User extends Component {
      componentWillUnmount(): void {
        onUnmount();
      }
      render() {
        return 42;
      }
    }

    const user = useStateX<boolean>();
    const Wrapper = () => user.use(true) && <User />;

    const root = mount(<Wrapper />);
    expectHtml(root).toBe('42');
    expect(onUnmount).toHaveBeenCalledTimes(0);

    user.set(false);
    await waitFor(() => {
      expect(onUnmount).toHaveBeenCalledTimes(1);
      expectHtml(root).toBe('');
    });
  });

  it('runs componentDidUpdate', async () => {
    const didUpdate = jest.fn();

    type Props = { id: number };
    type State = { age: number };
    const [ref, User] = genWithRef(
      { age: 20 },
      class User extends Component<Props, State> {
        override componentDidUpdate(prevProps: Props, prevState: State): void {
          didUpdate(prevProps, prevState);
        }
        render() {
          return (
            <>
              {this.props.id}, {this.state.age}
            </>
          );
        }
      },
    );

    const id = useStateX<number>();
    const Wrapper = () => <User id={id.use(1)} />;

    const root = mount(<Wrapper />);
    expectHtml(root).toBe('1, 20');
    expect(didUpdate).toHaveBeenCalledTimes(0);

    ref.current.setState({ age: 21 });
    await waitFor(() => {
      expect(didUpdate).toHaveBeenCalledTimes(1);
    });
    expectHtml(root).toBe('1, 21');
    expect(didUpdate).toHaveBeenCalledWith({ id: 1 }, { age: 20 });

    id.set(2);
    await waitFor(() => {
      expect(didUpdate).toHaveBeenCalledTimes(2);
    });
    expectHtml(root).toBe('2, 21');
    expect(didUpdate).toHaveBeenCalledWith({ id: 1 }, { age: 21 });
  });

  it('reads the context value', async () => {
    const ctx = createContext(42);
    class User extends Component {
      static contextType = ctx;
      declare context: number;

      render() {
        return <div>{this.context}</div>;
      }
    }

    const value = useStateX<number>();
    const Wrapper = () => (
      <ctx.Provider value={value.use(20)}>
        <User />
      </ctx.Provider>
    );

    const root = mount(<Wrapper />);
    expectHtml(root).toBe(`<div>20</div>`);

    value.set(444);
    await waitFor(() => {
      expectHtml(root).toBe(`<div>444</div>`);
    });
  });

  it('calls getDerivedStateFromProps to update the state', async () => {
    type Props = { age: number };
    type State = { ageNextYear: number; name: string };

    class User extends Component<Props, State> {
      state: State = { name: 'Karl', ageNextYear: -1 };

      static getDerivedStateFromProps(props: Props, state: State): State {
        return { ...state, ageNextYear: props.age + 1 };
      }

      render() {
        return (
          <div>
            Hey, I'm {this.state.name}. I am {this.props.age} years old. Next
            year I'll be {this.state.ageNextYear} years old
          </div>
        );
      }
    }

    const age = useStateX<number>();
    const Wrapper = () => <User age={age.use(20)} />;

    // 1st render
    const root = mount(<Wrapper />);
    expectHtml(root).toBe(
      `<div>Hey, I'm Karl. I am 20 years old. ` +
        `Next year I'll be 21 years old</div>`,
    );

    // 2nd render
    age.set(44);
    await waitFor(() => {
      expectHtml(root).toBe(
        `<div>Hey, I'm Karl. I am 44 years old. ` +
          `Next year I'll be 45 years old</div>`,
      );
    });
  });

  it('supports class components with function children (render prop) — JSX form', () => {
    // <Custom>{fn}</Custom> compiles to jsx(Custom, { children: fn }) — fn is
    // passed as a *named* prop, never goes through rest-spread, so this works.
    class Custom extends Component<{ children: (v: number) => number }> {
      render() {
        return this.props.children(3);
      }
    }
    expectHtml(mount(<Custom>{(v) => v ** 2}</Custom>)).toBe('9');
  });

  it('supports class components with function children (render prop) — legacy createElement form', () => {
    // antd-style: `createElement(Custom, props, fn)` collects `fn` into the
    // rest `...children`, so the legacy `createElement` ends up setting
    // `props.children = [fn]` (an array wrapping the function). The class
    // then tries `this.props.children(3)` on an array and crashes.
    class Custom extends Component<{ children: (v: number) => number }> {
      render() {
        return this.props.children(3);
      }
    }
    expectHtml(
      mount(
        createElement(
          Custom,
          null!,
          // @ts-ignore Class component are difficult to type properly.
          (v: number) => Number(v) ** 2,
        ),
      ),
    ).toBe('9');
  });

  it('passes props with defaultProps to shouldComponentUpdate', async () => {
    type Props = { id: number; age: number };
    const onCheck = jest.fn();

    class User extends Component<Props> {
      static defaultProps = { age: 21 };

      shouldComponentUpdate(nextProps: Props): boolean {
        onCheck(this.props, nextProps);
        return nextProps.id !== this.props.id;
      }

      render() {
        return `${this.props.id}, ${this.props.age}`;
      }
    }

    const props = useStateX<{ id: number; age?: number }>();
    const Wrapper = () => <User {...(props.use({ id: 1 }) as Props)} />;

    const root = mount(<Wrapper />);
    expectHtml(root).toBe('1, 21');
    expect(onCheck).not.toHaveBeenCalled();

    props.set({ id: 2 });
    await waitFor(() => expectHtml(root).toBe('2, 21'));
    expect(onCheck).toHaveBeenCalledTimes(1);
    expect(onCheck).toHaveBeenLastCalledWith(
      { id: 1, age: 21 },
      { id: 2, age: 21 },
    );

    props.set({ id: 2, age: 30 });
    await waitFor(() => expect(onCheck).toHaveBeenCalledTimes(2));
    expect(onCheck).toHaveBeenLastCalledWith(
      { id: 2, age: 21 },
      { id: 2, age: 30 },
    );
    expectHtml(root).toBe('2, 21');
  });

  it('compares the previous and the next state in shouldComponentUpdate', async () => {
    type State = { shown: number; hidden: number };
    const onCheck = jest.fn();
    const [ref, User] = genWithRef(
      { shown: 1, hidden: 1 },
      class User extends Component<{}, State> {
        shouldComponentUpdate(_nextProps: {}, nextState: State): boolean {
          onCheck(this.state, nextState);
          return nextState.shown !== this.state.shown;
        }
        render() {
          return `${this.state.shown}, ${this.state.hidden}`;
        }
      },
    );

    const root = mount(<User />);
    expectHtml(root).toBe('1, 1');

    ref.current.setState({ hidden: 2 });
    await waitFor(() => expect(onCheck).toHaveBeenCalledTimes(1));
    expect(onCheck).toHaveBeenLastCalledWith(
      { shown: 1, hidden: 1 },
      { shown: 1, hidden: 2 },
    );
    expectHtml(root).toBe('1, 1');
    expect(ref.current.state).toEqual({ shown: 1, hidden: 2 });

    ref.current.setState({ shown: 2 });
    await waitFor(() => expectHtml(root).toBe('2, 2'));
  });

  it('forceUpdate bypasses shouldComponentUpdate only once', async () => {
    const onCheck = jest.fn();
    let value = 1;
    const [ref, User] = genWithRef(
      {},
      class User extends Component {
        shouldComponentUpdate(): boolean {
          onCheck();
          return false;
        }
        render() {
          return value;
        }
      },
    );

    const root = mount(<User />);
    expectHtml(root).toBe('1');

    value = 2;
    ref.current.forceUpdate();
    await waitFor(() => expectHtml(root).toBe('2'));
    expect(onCheck).not.toHaveBeenCalled();

    value = 3;
    ref.current.setState({});
    await waitFor(() => expect(onCheck).toHaveBeenCalledTimes(1));
    await wait(5);
    expectHtml(root).toBe('2');
  });

  it("doesn't run componentDidUpdate when the render was skipped", async () => {
    type State = { value: number };
    const onCheck = jest.fn();
    const didUpdate = jest.fn();
    const [ref, User] = genWithRef(
      { value: 1 },
      class User extends Component<{}, State> {
        shouldComponentUpdate(_nextProps: {}, nextState: State): boolean {
          onCheck();
          return nextState.value !== 2;
        }
        componentDidUpdate(_prevProps: {}, prevState: State): void {
          didUpdate(prevState);
        }
        render() {
          return this.state.value;
        }
      },
    );

    const root = mount(<User />);
    await wait(5);

    ref.current.setState({ value: 2 });
    await waitFor(() => expect(onCheck).toHaveBeenCalledTimes(1));
    await wait(5);
    expectHtml(root).toBe('1');
    expect(didUpdate).not.toHaveBeenCalled();

    ref.current.setState({ value: 3 });
    await waitFor(() => expect(didUpdate).toHaveBeenCalledTimes(1));
    expectHtml(root).toBe('3');
    // Skipped updates still count as the previous state.
    expect(didUpdate).toHaveBeenCalledWith({ value: 2 });
  });

  it('passes the context to shouldComponentUpdate, but context changes bypass it', async () => {
    const ctx = createContext(0);
    const onCheck = jest.fn();
    const [ref, User] = genWithRef(
      {},
      class User extends Component {
        static contextType = ctx;
        declare context: number;

        shouldComponentUpdate(
          _nextProps: {},
          _nextState: {},
          nextContext: unknown,
        ): boolean {
          onCheck(nextContext);
          return false;
        }
        render() {
          return this.context;
        }
      },
    );

    const value = useStateX<number>();
    const Wrapper = () => (
      <ctx.Provider value={value.use(20)}>
        <User />
      </ctx.Provider>
    );

    const root = mount(<Wrapper />);
    expectHtml(root).toBe('20');

    value.set(30);
    await waitFor(() => expectHtml(root).toBe('30'));
    expect(onCheck).not.toHaveBeenCalled();

    ref.current.setState({});
    await waitFor(() => expect(onCheck).toHaveBeenCalledTimes(1));
    expect(onCheck).toHaveBeenCalledWith(30);
  });
});
