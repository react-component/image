import { act, fireEvent, render } from '@testing-library/react';
import React from 'react';
import Image from '../src';

describe('preview.viewTransition', () => {
  const original = document.startViewTransition;
  const originalObserver = window.IntersectionObserver;
  const activeTransition = Object.getOwnPropertyDescriptor(document, 'activeViewTransition');
  const matchMedia = window.matchMedia;
  const name = (node: HTMLElement) => node.style.viewTransitionName;
  const named = () => Array.from(document.images).filter(node => name(node));

  let observed: Element[];
  let disconnect: jest.Mock;
  let report: (...ratios: number[]) => void;
  let update: ViewTransitionUpdateCallback;
  let finish: () => void;
  let skip: jest.Mock;
  let start: jest.Mock;

  beforeEach(() => {
    report = undefined;
    observed = [];
    disconnect = undefined;
    window.IntersectionObserver = jest.fn().mockImplementation(callback => {
      const targets: Element[] = [];
      observed = targets;
      disconnect = jest.fn();
      report = (...ratios) => {
        const entries = targets.map((target, index) => ({
          target,
          intersectionRatio: ratios[index] ?? 1,
        }));
        act(() => callback(entries));
      };
      return { observe: (target: Element) => targets.push(target), disconnect };
    });
    jest.spyOn(HTMLImageElement.prototype, 'naturalWidth', 'get').mockReturnValue(200);
    jest.spyOn(HTMLImageElement.prototype, 'complete', 'get').mockReturnValue(true);
    jest.spyOn(HTMLImageElement.prototype, 'getBoundingClientRect').mockReturnValue({
      width: 200,
      height: 100,
      left: 0,
      right: 200,
      top: 0,
      bottom: 100,
    } as DOMRect);
    start = jest.fn(callback => {
      update = callback;
      const finished = new Promise<void>(resolve => {
        finish = resolve;
      });
      skip = jest.fn(finish);
      return { ready: Promise.resolve(), finished, skipTransition: skip };
    });
    document.startViewTransition = start;
    Object.defineProperty(document, 'activeViewTransition', { value: null, configurable: true });
  });

  afterEach(() => {
    jest.restoreAllMocks();
    document.startViewTransition = original;
    if (activeTransition) {
      Object.defineProperty(document, 'activeViewTransition', activeTransition);
    } else {
      Reflect.deleteProperty(document, 'activeViewTransition');
    }
    window.matchMedia = matchMedia;
    window.IntersectionObserver = originalObserver;
  });

  it('waits for controlled open and moves one name between the thumbnail and portal', async () => {
    const afterOpenChange = jest.fn();
    const image = (open: boolean) => (
      <Image
        src="thumb.jpg"
        preview={{
          src: 'full.jpg',
          viewTransition: true,
          viewTransitionName: 'gallery',
          open,
          afterOpenChange,
        }}
      />
    );
    const { container, rerender } = render(image(false));
    const thumb = container.querySelector('img');
    fireEvent.click(thumb);
    expect(start).not.toHaveBeenCalled();
    rerender(image(true));
    report();
    expect(named()).toEqual([thumb]);
    const sharedName = name(thumb);
    expect(sharedName).toBe('gallery-expand');
    await act(async () => {
      await update();
    });
    const preview = document.querySelector<HTMLImageElement>('.rc-image-preview-img');
    expect(preview.getAttribute('src')).toBe('full.jpg');
    expect(named()).toEqual([preview]);
    expect(name(preview)).toBe(sharedName);
    expect(afterOpenChange).not.toHaveBeenCalled();
    await act(async () => finish());
    expect(afterOpenChange).toHaveBeenCalledWith(true);
    expect(named()).toEqual([]);
    expect(name(document.documentElement)).toBeFalsy();
    rerender(image(false));
    report();
    expect(name(preview)).toBe('gallery-collapse');
    expect(named()).toEqual([preview]);
    await act(async () => {
      await update();
    });
    expect(named()).toEqual([thumb]);
    await act(async () => finish());
    expect(afterOpenChange).toHaveBeenLastCalledWith(false);
    expect(named()).toEqual([]);
  });

  it('returns to the current registered image even when sources are identical', async () => {
    const { container } = render(
      <Image.PreviewGroup preview={{ viewTransition: true }}>
        <Image src="same.jpg" />
        <Image src="same.jpg" />
      </Image.PreviewGroup>,
    );
    const [first, second] = Array.from(container.querySelectorAll('img'));
    fireEvent.click(first);
    report();
    expect(named()).toEqual([first]);
    await act(async () => {
      await update();
      finish();
    });
    fireEvent.keyDown(window, { keyCode: 39 });
    fireEvent.click(document.querySelector('.rc-image-preview-mask'));
    report();
    // The outgoing snapshot keeps the current thumbnail visible under the moving preview.
    expect(name(first.parentElement)).toBeFalsy();
    expect(name(second.parentElement)).toBe('rc-image-thumbnail');
    await act(async () => {
      await update();
    });
    expect(name(second.parentElement)).toBeFalsy();
    expect(named()).toEqual([second]);
    await act(async () => finish());
    expect(named()).toEqual([]);
  });

  it.each([true, false])('notifies once when switching images during open=%s', async open => {
    const afterOpenChange = jest.fn();
    const group = (visible: boolean, current: number) => (
      <Image.PreviewGroup
        preview={{ viewTransition: true, open: visible, current, afterOpenChange }}
      >
        <Image src="a.jpg" />
        <Image src="b.jpg" />
      </Image.PreviewGroup>
    );
    const { rerender } = render(group(!open, 0));
    afterOpenChange.mockClear();
    rerender(group(open, 0));
    report();
    expect(start).toHaveBeenCalledTimes(1);
    await act(async () => {
      await update();
    });
    expect(afterOpenChange).not.toHaveBeenCalled();
    rerender(group(open, 1));
    await act(async () => finish());
    expect(afterOpenChange.mock.calls).toEqual([[open]]);
    expect(named()).toEqual([]);
  });

  it.each([true, false])(
    'notifies open=%s once when a reversal is cancelled before intersection',
    async open => {
      const afterOpenChange = jest.fn();
      const image = (visible: boolean) => (
        <Image src="a.jpg" preview={{ open: visible, viewTransition: true, afterOpenChange }} />
      );
      const { rerender } = render(image(!open));
      afterOpenChange.mockClear();
      rerender(image(open));
      report();
      await act(async () => {
        await update();
      });
      rerender(image(!open));
      expect(afterOpenChange).not.toHaveBeenCalled();

      // Cancel the reversal before the observer can start another transition.
      rerender(image(open));
      report();
      await act(async () => finish());
      expect(start).toHaveBeenCalledTimes(1);
      expect(afterOpenChange.mock.calls).toEqual([[open]]);
    },
  );

  it('does not replay a deferred open after a fallback close', async () => {
    const afterOpenChange = jest.fn();
    const image = (open: boolean) => (
      <Image src="a.jpg" preview={{ open, viewTransition: true, afterOpenChange }} />
    );
    const { rerender } = render(image(false));
    rerender(image(true));
    report();
    await act(async () => {
      await update();
    });
    rerender(image(false));
    report(0, 1);
    expect(afterOpenChange.mock.calls).toEqual([[false]]);

    rerender(image(true));
    expect(afterOpenChange.mock.calls).toEqual([[false]]);
    report();
    await act(async () => {
      await update();
      finish();
    });
    expect(afterOpenChange.mock.calls).toEqual([[false], [true]]);
  });

  it('discards a deferred notification when open is reversed', async () => {
    const afterOpenChange = jest.fn();
    const image = (open: boolean) => (
      <Image src="a.jpg" preview={{ open, viewTransition: true, afterOpenChange }} />
    );
    const { rerender } = render(image(false));
    rerender(image(true));
    report();
    await act(async () => {
      await update();
    });
    rerender(image(false));
    report();
    await act(async () => {
      await update();
      finish();
    });
    expect(afterOpenChange.mock.calls).toEqual([[false]]);
  });

  it('falls back on close when the current thumbnail is clipped by a scroll container', async () => {
    const { container } = render(
      <div style={{ overflow: 'auto' }}>
        <Image.PreviewGroup preview={{ viewTransition: true }}>
          <Image src="a.jpg" />
          <Image src="b.jpg" />
        </Image.PreviewGroup>
      </div>,
    );
    const [first, second] = Array.from(container.querySelectorAll('img'));
    fireEvent.click(first);
    expect(observed).toEqual([first]);
    report(0.5);
    expect(start).toHaveBeenCalledTimes(1);
    await act(async () => {
      await update();
      finish();
    });
    fireEvent.keyDown(window, { keyCode: 39 });
    fireEvent.click(document.querySelector('.rc-image-preview-mask'));
    expect(observed).toEqual([second, document.querySelector('.rc-image-preview-img')]);
    report(0, 1);
    expect(start).toHaveBeenCalledTimes(1);
    expect(document.querySelector('[role="dialog"]')).toBeNull();
  });

  it.each([
    { style: { clipPath: 'inset(0 0 0 150px)' }, ratio: 0 },
    { style: { overflow: 'hidden', height: 100 }, ratio: 1 },
    { style: { overflow: 'hidden', transform: 'scaleX(-1)' }, ratio: 0.5 },
    { style: { overflow: 'hidden', display: 'contents' }, ratio: 1 },
  ])('uses the browser intersection for $style', ({ style, ratio }) => {
    const { container } = render(
      <div style={style}>
        <Image
          src="a.jpg"
          styles={{ root: { position: 'absolute', top: 250 } }}
          preview={{ viewTransition: true }}
        />
      </div>,
    );
    fireEvent.click(container.querySelector('img'));
    expect(start).not.toHaveBeenCalled();
    report(ratio);
    expect(start).toHaveBeenCalledTimes(ratio ? 1 : 0);
    expect(disconnect).toHaveBeenCalled();
    if (!ratio) expect(document.querySelector('[role="dialog"]')).toBeTruthy();
  });

  it('respects clipping by the body even when the thumbnail is inside the viewport', () => {
    const originalStyle = document.body.style.cssText;
    try {
      document.body.style.cssText = 'overflow:hidden;height:100px';
      const { container } = render(<Image src="a.jpg" preview={{ viewTransition: true }} />);
      const thumb = container.querySelector('img');
      thumb.getBoundingClientRect = () => new DOMRect(0, 170, 100, 100);
      fireEvent.click(thumb);
      report(0);
      expect(start).not.toHaveBeenCalled();
      expect(document.querySelector('[role="dialog"]')).toBeTruthy();
    } finally {
      document.body.style.cssText = originalStyle;
    }
  });

  it('falls back when the outgoing preview is clipped', () => {
    const image = (open: boolean) => <Image src="a.jpg" preview={{ open, viewTransition: true }} />;
    const { container, rerender } = render(image(true));
    rerender(image(false));
    expect(observed).toEqual([
      container.querySelector('img'),
      document.querySelector('.rc-image-preview-img'),
    ]);
    report(1, 0);
    expect(start).not.toHaveBeenCalled();
    expect(document.querySelector('[role="dialog"]')).toBeNull();
  });

  it('restores the original inline priority on completion', async () => {
    const root = document.documentElement;
    root.style.setProperty('view-transition-name', 'host', 'important');
    try {
      const { container } = render(<Image src="a.jpg" preview={{ viewTransition: true }} />);
      fireEvent.click(container.querySelector('img'));
      report();
      expect(name(root)).toBe('none');
      await act(async () => {
        await update();
        finish();
      });
      expect(name(root)).toBe('host');
      expect(root.style.getPropertyPriority('view-transition-name')).toBe('important');
    } finally {
      root.style.removeProperty('view-transition-name');
    }
  });

  it('ignores duplicate close requests while waiting for intersection', async () => {
    const onOpenChange = jest.fn();
    const afterOpenChange = jest.fn();
    const { container } = render(
      <Image src="a.jpg" preview={{ viewTransition: true, onOpenChange, afterOpenChange }} />,
    );
    fireEvent.click(container.querySelector('img'));
    report();
    await act(async () => {
      await update();
      finish();
    });
    fireEvent.keyDown(window, { key: 'Escape' });
    fireEvent.keyDown(window, { key: 'Escape' });
    expect(onOpenChange.mock.calls).toEqual([[true], [false]]);
    expect(start).toHaveBeenCalledTimes(1);
    report();
    await act(async () => {
      await update();
      finish();
    });
    expect(afterOpenChange.mock.calls).toEqual([[true], [false]]);
  });

  it('disconnects and ignores queued intersections on reversal and unmount', () => {
    const image = (open: boolean) => <Image src="a.jpg" preview={{ open, viewTransition: true }} />;
    const { rerender, unmount } = render(image(false));
    rerender(image(true));
    rerender(image(false));
    expect(disconnect).toHaveBeenCalled();
    report();
    expect(document.querySelector('[role="dialog"]')).toBeNull();
    rerender(image(true));
    unmount();
    expect(disconnect).toHaveBeenCalled();
    report();
    expect(start).not.toHaveBeenCalled();
  });

  it('falls back if the observer times out and ignores a late result', () => {
    jest.useFakeTimers();
    try {
      const { container } = render(<Image src="a.jpg" preview={{ viewTransition: true }} />);
      fireEvent.click(container.querySelector('img'));
      act(() => {
        jest.advanceTimersByTime(150);
      });
      expect(disconnect).toHaveBeenCalled();
      expect(document.querySelector('[role="dialog"]')).toBeTruthy();
      report();
      expect(start).not.toHaveBeenCalled();
    } finally {
      jest.useRealTimers();
    }
  });

  it('rechecks active transitions after waiting for intersection', () => {
    const { container } = render(<Image src="a.jpg" preview={{ viewTransition: true }} />);
    fireEvent.click(container.querySelector('img'));
    Object.defineProperty(document, 'activeViewTransition', { value: {}, configurable: true });
    report();
    expect(start).not.toHaveBeenCalled();
    expect(document.querySelector('[role="dialog"]')).toBeTruthy();
  });

  it('ignores stale updates on reversal and cleans up on unmount', async () => {
    const image = (open: boolean) => <Image src="a.jpg" preview={{ open, viewTransition: true }} />;
    const { rerender, unmount } = render(image(false));
    rerender(image(true));
    report();
    rerender(image(false));
    expect(skip).toHaveBeenCalled();
    await act(async () => {
      await update();
    });
    expect(document.querySelector('[role="dialog"]')).toBeNull();
    rerender(image(true));
    report();
    unmount();
    expect(skip).toHaveBeenCalled();
    expect(name(document.documentElement)).toBeFalsy();
  });

  it('does not guess a thumbnail for items-only groups', () => {
    const group = (open: boolean) => (
      <Image.PreviewGroup items={['a.jpg']} preview={{ open, viewTransition: true }} />
    );
    const { rerender } = render(group(false));
    rerender(group(true));
    expect(document.querySelector('[role="dialog"]')).toBeTruthy();
    rerender(group(false));
    expect(start).not.toHaveBeenCalled();
  });

  it('falls back if the browser skips before taking the first snapshot', async () => {
    start.mockImplementationOnce(callback => {
      update = callback;
      return { ready: Promise.reject(new Error('skipped')), finished: Promise.resolve() };
    });
    const { container } = render(<Image src="a.jpg" preview={{ viewTransition: true }} />);
    fireEvent.click(container.querySelector('img'));
    await act(async () => report());
    await act(async () => {
      await update();
    });
    expect(document.querySelector('[role="dialog"]')).toBeTruthy();
    expect(named()).toEqual([]);
    expect(name(document.documentElement)).toBeFalsy();
  });

  it('observes the thumbnail after a separate preview source decodes', async () => {
    const full = document.createElement('img');
    full.decode = jest.fn().mockResolvedValue(undefined);
    jest.spyOn(window, 'Image').mockImplementation(() => full);
    const { container } = render(
      <Image src="thumb.jpg" preview={{ src: 'full.jpg', viewTransition: true }} />,
    );
    const thumb = container.querySelector('img');
    fireEvent.click(thumb);
    expect(observed).toHaveLength(0);
    await act(async () => {});
    expect(observed).toEqual([thumb]);
    report();
    expect(start).toHaveBeenCalledTimes(1);
  });

  it('ignores a decoded preview source after a controlled close', async () => {
    const full = document.createElement('img');
    let finishDecode: () => void;
    full.decode = jest.fn(
      () =>
        new Promise<void>(resolve => {
          finishDecode = resolve;
        }),
    );
    jest.spyOn(window, 'Image').mockImplementation(() => full);
    const image = (open: boolean) => (
      <Image src="thumb.jpg" preview={{ src: 'full.jpg', viewTransition: true, open }} />
    );
    const { rerender } = render(image(false));
    rerender(image(true));
    expect(full.decode).toHaveBeenCalledTimes(1);
    rerender(image(false));
    report();
    await act(async () => finishDecode());
    expect(start).not.toHaveBeenCalled();
    expect(document.querySelector('[role="dialog"]')).toBeNull();
  });

  it('does not interrupt an active document transition', () => {
    const other = { skipTransition: jest.fn() };
    Object.defineProperty(document, 'activeViewTransition', { value: other, configurable: true });
    const { container } = render(<Image src="a.jpg" preview={{ viewTransition: true }} />);
    fireEvent.click(container.querySelector('img'));
    expect(start).not.toHaveBeenCalled();
    expect(other.skipTransition).not.toHaveBeenCalled();
    expect(document.querySelector('[role="dialog"]')).toBeTruthy();
  });

  it('falls back when the browser cannot report an active transition', () => {
    Reflect.deleteProperty(document, 'activeViewTransition');
    const { container } = render(<Image src="a.jpg" preview={{ viewTransition: true }} />);
    fireEvent.click(container.querySelector('img'));
    expect(start).not.toHaveBeenCalled();
    expect(document.querySelector('[role="dialog"]')).toBeTruthy();
  });

  it.each([
    'default',
    'reduced motion',
    'offscreen',
    'imageRender',
    'unavailable',
    'no observer',
    'throws',
  ])('keeps preview functional for %s', reason => {
    if (reason === 'reduced motion') {
      window.matchMedia = jest.fn().mockReturnValue({ matches: true });
    }
    if (reason === 'unavailable') {
      document.startViewTransition = undefined;
    }
    if (reason === 'no observer') window.IntersectionObserver = undefined;
    if (reason === 'throws') {
      start.mockImplementation(() => {
        throw new Error('skipped');
      });
    }
    const { container } = render(
      <Image
        src="a.jpg"
        preview={{
          viewTransition: reason !== 'default',
          imageRender: reason === 'imageRender' ? node => node : undefined,
        }}
      />,
    );
    const thumb = container.querySelector('img');
    if (reason === 'offscreen') {
      const rect = thumb.getBoundingClientRect();
      thumb.getBoundingClientRect = () => ({
        ...rect,
        top: window.innerHeight,
        bottom: window.innerHeight + rect.height,
      });
    }
    fireEvent.click(thumb);
    if (reason === 'throws') report();
    expect(start).toHaveBeenCalledTimes(reason === 'throws' ? 1 : 0);
    expect(document.querySelector('[role="dialog"]')).toBeTruthy();
    expect(named()).toEqual([]);
    expect(name(document.documentElement)).toBeFalsy();
  });
});
