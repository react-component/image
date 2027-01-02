import { act, fireEvent, render, waitFor } from '@testing-library/react';
import React from 'react';
import Image from '../src';

// Enable real CSSMotion classes even though JSDOM has no transition events.
jest.mock('@rc-component/motion', () =>
  jest.requireActual('@rc-component/motion').genCSSMotion(true),
);

describe('preview.viewTransition fallback motion', () => {
  const originalObserver = window.IntersectionObserver;

  beforeEach(() => {
    window.IntersectionObserver = jest.fn().mockImplementation(callback => ({
      observe: (target: Element) => callback([{ target, intersectionRatio: 1 }]),
      disconnect: jest.fn(),
    }));
  });

  afterEach(() => {
    window.IntersectionObserver = originalObserver;
  });

  it.each(['loading', 'broken', 'decode failed', 'decode timeout', 'auto-sized'])(
    'keeps the fade when preview.src is %s',
    async reason => {
      const start = jest.fn(() => ({
        ready: Promise.resolve(),
        finished: Promise.resolve(),
        skipTransition: jest.fn(),
      }));
      const afterOpenChange = jest.fn();
      const autoSized = reason === 'auto-sized';
      const { container } = render(
        <Image
          src="thumb.jpg"
          loading="lazy"
          srcSet={autoSized ? 'sm.jpg 150w, xl.jpg 700w' : undefined}
          sizes={autoSized ? 'auto, 80vw' : undefined}
          preview={{
            src: autoSized ? undefined : 'full.jpg',
            viewTransition: true,
            afterOpenChange,
          }}
        />,
      );
      const thumb = container.querySelector('img');
      const full = document.createElement('img');
      let finishDecode: () => void;
      const decode = jest.fn(() =>
        reason === 'decode timeout'
          ? new Promise<void>(resolve => {
              finishDecode = resolve;
            })
          : Promise.reject(new Error('decode failed')),
      );
      Object.defineProperties(thumb, { complete: { value: true }, naturalWidth: { value: 200 } });
      thumb.getBoundingClientRect = () => new DOMRect(0, 0, 200, 100);
      Object.defineProperties(full, {
        complete: { value: reason !== 'loading' },
        naturalWidth: { value: reason === 'broken' ? 0 : 200 },
        decode: { value: decode },
      });
      const original = Object.getOwnPropertyDescriptor(document, 'startViewTransition');
      const active = Object.getOwnPropertyDescriptor(document, 'activeViewTransition');
      Object.defineProperty(document, 'startViewTransition', {
        configurable: true,
        writable: true,
        value: start,
      });
      Object.defineProperty(document, 'activeViewTransition', { value: null, configurable: true });
      jest.spyOn(window, 'Image').mockImplementation(() => full);
      try {
        fireEvent.click(thumb);
        await waitFor(() => expect(document.querySelector('.fade-appear-active')).toBeTruthy());
        if (finishDecode) await act(async () => finishDecode());
        expect(start).not.toHaveBeenCalled();
        expect(decode).toHaveBeenCalledTimes(reason.startsWith('decode') ? 1 : 0);
        expect(afterOpenChange).not.toHaveBeenCalled();
        fireEvent.transitionEnd(document.querySelector('[role="dialog"]'));
        expect(afterOpenChange.mock.calls).toEqual([[true]]);
      } finally {
        jest.restoreAllMocks();
        if (original) Object.defineProperty(document, 'startViewTransition', original);
        else Reflect.deleteProperty(document, 'startViewTransition');
        if (active) Object.defineProperty(document, 'activeViewTransition', active);
        else Reflect.deleteProperty(document, 'activeViewTransition');
      }
    },
  );
});
