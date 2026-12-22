import { useEffect, useState } from '~/index';
import { act } from '~/testing';
import { expectHtml, mount } from '../helpers';

describe('act', () => {
  it('waits across roots for effects scheduled before act and their updates', async () => {
    const Counter = ({ target }: { target: number }) => {
      const [count, setCount] = useState(0);
      useEffect(() => {
        if (count < target) setCount(count + 1);
      }, [count, target]);
      return count;
    };

    const first = mount(<Counter target={1} />);
    const second = mount(<Counter target={2} />);
    expectHtml(first).toBe('0');
    expectHtml(second).toBe('0');

    await act(() => {});

    expectHtml(first).toBe('1');
    expectHtml(second).toBe('2');
  });
});
