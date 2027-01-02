import { act, fireEvent, render } from '@testing-library/react';
import React from 'react';
import Image from '../src';

describe('preview.viewTransition', () => {
  const original = document.startViewTransition;
  const activeTransition = Object.getOwnPropertyDescriptor(document, 'activeViewTransition');
  const matchMedia = window.matchMedia;
  const name = (node: HTMLElement) => node.style.viewTransitionName;
  const named = () => Array.from(document.images).filter(node => name(node));

  let update: ViewTransitionUpdateCallback;
  let finish: () => void;
  let skip: jest.Mock;
  let start: jest.Mock;

  beforeEach(() => {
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
    expect(named()).toEqual([first]);
    await act(async () => {
      await update();
      finish();
    });
    fireEvent.keyDown(window, { keyCode: 39 });
    fireEvent.click(document.querySelector('.rc-image-preview-mask'));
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

  it('discards a deferred notification when open is reversed', async () => {
    const afterOpenChange = jest.fn();
    const image = (open: boolean) => (
      <Image src="a.jpg" preview={{ open, viewTransition: true, afterOpenChange }} />
    );
    const { rerender } = render(image(false));
    rerender(image(true));
    await act(async () => {
      await update();
    });
    rerender(image(false));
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
    const scroller = container.firstElementChild;
    const [first, second] = Array.from(container.querySelectorAll('img'));
    const rect = first.getBoundingClientRect();
    jest.spyOn(scroller, 'getBoundingClientRect').mockReturnValue(rect);
    Object.defineProperties(scroller, {
      clientWidth: { value: rect.width },
      clientHeight: { value: rect.height },
    });
    // The first image is partially visible. The second is inside the viewport but fully clipped.
    first.getBoundingClientRect = () => ({ ...rect, top: 50, bottom: 150 });
    second.getBoundingClientRect = () => ({ ...rect, top: 200, bottom: 300 });
    fireEvent.click(first);
    expect(start).toHaveBeenCalledTimes(1);
    await act(async () => {
      await update();
      finish();
    });
    expect(skip).not.toHaveBeenCalled();
    fireEvent.keyDown(window, { keyCode: 39 });
    fireEvent.click(document.querySelector('.rc-image-preview-mask'));
    expect(start).toHaveBeenCalledTimes(1);
    expect(document.querySelector('[role="dialog"]')).toBeNull();
  });

  it('keeps the fixed preview visible outside a scrolling portal container', async () => {
    const { container: host } = render(<div style={{ overflow: 'auto' }} />);
    const scroller = host.firstElementChild as HTMLElement;
    scroller.getBoundingClientRect = () => new DOMRect(0, 300, 200, 100);
    Object.defineProperties(scroller, {
      clientWidth: { value: 200 },
      clientHeight: { value: 100 },
    });
    const { container } = render(
      <Image
        src="a.jpg"
        styles={{ popup: { root: { position: 'fixed' } } }}
        preview={{ viewTransition: true, getContainer: scroller }}
      />,
    );
    fireEvent.click(container.querySelector('img'));
    await act(async () => {
      await update();
      finish();
    });
    expect(skip).not.toHaveBeenCalled();
    fireEvent.click(scroller.querySelector('.rc-image-preview-mask'));
    expect(start).toHaveBeenCalledTimes(2);
    await act(async () => {
      await update();
      finish();
    });
    expect(skip).not.toHaveBeenCalled();
  });

  it('ignores overflow on a display: contents wrapper', () => {
    const { container } = render(
      <div style={{ display: 'contents', overflow: 'hidden' }}>
        <Image src="a.jpg" preview={{ viewTransition: true }} />
      </div>,
    );
    fireEvent.click(container.querySelector('img'));
    expect(start).toHaveBeenCalledTimes(1);
  });

  it.each([
    { scaleX: 2, scaleY: 1, left: 150, top: 20, visible: true },
    { scaleX: 1, scaleY: 2, left: 20, top: 150, visible: true },
    { scaleX: 0.5, scaleY: 0.5, left: 60, top: 20, visible: false },
  ])(
    'checks thumbnail clipping at scale($scaleX, $scaleY)',
    ({ scaleX, scaleY, left, top, visible }) => {
      const { container } = render(
        <div style={{ overflow: 'hidden', transform: `scale(${scaleX}, ${scaleY})` }}>
          <Image src="a.jpg" preview={{ viewTransition: true }} />
        </div>,
      );
      const wrapper = container.firstElementChild;
      wrapper.getBoundingClientRect = () => new DOMRect(0, 0, 100 * scaleX, 100 * scaleY);
      Object.defineProperties(wrapper, {
        offsetWidth: { value: 100 },
        offsetHeight: { value: 100 },
        clientWidth: { value: 100 },
        clientHeight: { value: 100 },
      });
      const thumb = container.querySelector('img');
      thumb.getBoundingClientRect = () => new DOMRect(left, top, 20, 20);
      fireEvent.click(thumb);
      expect(start).toHaveBeenCalledTimes(visible ? 1 : 0);
    },
  );

  it.each([
    { scale: '-2 1', left: 100, top: 150, visible: true },
    { scale: '-2 1', left: 250, top: 150, visible: false },
    { scale: '1 -2', left: 150, top: 100, visible: true },
    { scale: '1 -2', left: 150, top: 250, visible: false },
    { scale: '-2', left: 100, top: 100, visible: true },
    { scale: '2 1', outerFlip: true, left: 100, top: 150, visible: true },
    { scale: '-2 1', outerFlip: true, left: 250, top: 150, visible: true },
  ])(
    'checks mirrored clipping at scale $scale with a thumbnail at ($left, $top), visible=$visible',
    ({ scale, outerFlip, left, top, visible }) => {
      const { container } = render(
        <div style={{ overflow: 'hidden', scale }}>
          <Image src="a.jpg" preview={{ viewTransition: true }} />
        </div>,
      );
      const wrapper = container.firstElementChild;
      // Only the left and top edges have borders. Mirroring moves them to the opposite edges.
      const [x, y = x] = scale.split(' ').map(Number);
      wrapper.getBoundingClientRect = () => new DOMRect(0, 0, 200 * Math.abs(x), 200 * Math.abs(y));
      Object.defineProperties(wrapper, {
        offsetWidth: { value: 200 },
        offsetHeight: { value: 200 },
        clientLeft: { value: 100 },
        clientTop: { value: 100 },
        clientWidth: { value: 100 },
        clientHeight: { value: 100 },
      });
      const thumb = container.querySelector('img');
      thumb.getBoundingClientRect = () => new DOMRect(left, top, 20, 20);

      if (outerFlip) container.style.transform = 'scaleX(-1)';
      // JSDOM does not implement DOMMatrixReadOnly.
      const mockMatrix = outerFlip && !window.DOMMatrixReadOnly;
      if (mockMatrix) {
        Object.defineProperty(window, 'DOMMatrixReadOnly', {
          configurable: true,
          value: jest.fn().mockImplementation(() => ({ a: -1, d: 1 })),
        });
      }
      try {
        fireEvent.click(thumb);
      } finally {
        if (mockMatrix) Reflect.deleteProperty(window, 'DOMMatrixReadOnly');
      }
      expect(start).toHaveBeenCalledTimes(visible ? 1 : 0);
    },
  );

  it('ignores stale updates on reversal and cleans up on unmount', async () => {
    const image = (open: boolean) => <Image src="a.jpg" preview={{ open, viewTransition: true }} />;
    const { rerender, unmount } = render(image(false));
    rerender(image(true));
    rerender(image(false));
    expect(skip).toHaveBeenCalled();
    await act(async () => {
      await update();
    });
    expect(document.querySelector('[role="dialog"]')).toBeNull();
    rerender(image(true));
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
    await act(async () => {
      fireEvent.click(container.querySelector('img'));
    });
    await act(async () => {
      await update();
    });
    expect(document.querySelector('[role="dialog"]')).toBeTruthy();
    expect(named()).toEqual([]);
    expect(name(document.documentElement)).toBeFalsy();
  });

  it('keeps the preview open if the image cannot be decoded', async () => {
    const { container } = render(
      <Image src="a.jpg" preview={{ viewTransition: true, src: 'b.jpg' }} />,
    );
    fireEvent.click(container.querySelector('img'));
    const thumb = container.querySelector('img');
    jest.spyOn(HTMLImageElement.prototype, 'complete', 'get').mockImplementation(function () {
      return this === thumb;
    });
    const decode = jest.fn().mockRejectedValue(new Error('decode failed'));
    const previous = Object.getOwnPropertyDescriptor(HTMLImageElement.prototype, 'decode');
    Object.defineProperty(HTMLImageElement.prototype, 'decode', {
      value: decode,
      configurable: true,
    });
    try {
      await act(async () => {
        await update();
      });
    } finally {
      if (previous) {
        Object.defineProperty(HTMLImageElement.prototype, 'decode', previous);
      } else {
        Reflect.deleteProperty(HTMLImageElement.prototype, 'decode');
      }
    }
    expect(decode).toHaveBeenCalled();
    expect(skip).toHaveBeenCalled();
    expect(document.querySelector('[role="dialog"]')).toBeTruthy();
    expect(named()).toEqual([]);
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

  it.each(['default', 'reduced motion', 'offscreen', 'imageRender', 'unavailable', 'throws'])(
    'keeps preview functional for %s',
    reason => {
      if (reason === 'reduced motion') {
        window.matchMedia = jest.fn().mockReturnValue({ matches: true });
      }
      if (reason === 'unavailable') {
        document.startViewTransition = undefined;
      }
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
      expect(start).toHaveBeenCalledTimes(reason === 'throws' ? 1 : 0);
      expect(document.querySelector('[role="dialog"]')).toBeTruthy();
      expect(named()).toEqual([]);
      expect(name(document.documentElement)).toBeFalsy();
    },
  );
});
