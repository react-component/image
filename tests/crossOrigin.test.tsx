/** @jest-environment ./tests/utils/iframeEnvironment.cjs */
import { render } from '@testing-library/react';
import React from 'react';
import Image from '../src';

declare function setWindowTop(top: Window): void;

function spyOnDragListeners(view: Window) {
  const add = jest.spyOn(view, 'addEventListener');
  const remove = jest.spyOn(view, 'removeEventListener');
  const dragEvents = ([type]: [string, ...unknown[]]) => type === 'mousemove' || type === 'mouseup';
  return {
    added: () => add.mock.calls.filter(dragEvents),
    removed: () => remove.mock.calls.filter(dragEvents),
  };
}

describe('iframe preview drag listeners', () => {
  afterEach(() => {
    setWindowTop(window);
    jest.restoreAllMocks();
  });

  it('keeps drag listeners local when the parent is cross-origin', () => {
    const denied = jest.fn(() => {
      throw new DOMException('Cross-origin window', 'SecurityError');
    });
    setWindowTop(
      Object.defineProperties(
        {},
        {
          addEventListener: { get: denied },
          removeEventListener: { get: denied },
        },
      ) as Window,
    );

    const local = spyOnDragListeners(window);
    const { unmount } = render(<Image src="test.png" preview={{ open: true }} />);

    expect(
      local
        .added()
        .map(([type]) => type)
        .sort(),
    ).toEqual(['mousemove', 'mouseup']);
    unmount();
    expect(denied).not.toHaveBeenCalled();
    expect(local.removed()).toEqual(local.added());
  });

  it('uses the outermost reachable window in a nested iframe', () => {
    const frame = document.createElement('iframe');
    document.body.appendChild(frame);
    try {
      const ancestor = frame.contentWindow;
      const middleFrame = ancestor.document.createElement('iframe');
      ancestor.document.body.appendChild(middleFrame);
      // The preview window sits inside middleFrame; ancestor is the last same-origin window.
      jest
        .spyOn(window, 'frameElement', 'get')
        .mockReturnValue(middleFrame.contentDocument.createElement('iframe'));
      jest.spyOn(ancestor, 'frameElement', 'get').mockReturnValue(null);
      const local = spyOnDragListeners(window);
      const outer = spyOnDragListeners(ancestor);
      const middle = spyOnDragListeners(middleFrame.contentWindow);
      const { unmount } = render(<Image src="test.png" preview={{ open: true }} />);

      expect(outer.added()).toHaveLength(2);
      expect(outer.added()).toEqual(local.added());
      expect(middle.added()).toEqual([]);
      unmount();
      expect(outer.removed()).toEqual(outer.added());
      expect(local.removed()).toEqual(local.added());
    } finally {
      frame.remove();
    }
  });

  it('only removes listeners installed while movable was enabled', () => {
    const local = spyOnDragListeners(window);
    const { rerender, unmount } = render(
      <Image src="test.png" preview={{ open: true, movable: false }} />,
    );
    expect(local.added()).toEqual([]);

    rerender(<Image src="test.png" preview={{ open: true }} />);
    expect(local.removed()).toEqual([]);
    expect(local.added()).toHaveLength(2);

    rerender(<Image src="test.png" preview={{ open: true, movable: false }} />);
    expect(local.removed()).toEqual(local.added());
    unmount();
    expect(local.removed()).toEqual(local.added());
  });
});
