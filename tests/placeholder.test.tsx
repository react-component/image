import { spyElementPrototypes } from '@rc-component/util';
import { act, fireEvent, render } from '@testing-library/react';
import React from 'react';
import Image from '../src';

describe('Placeholder', () => {
  beforeEach(() => {
    jest.useFakeTimers();
  });

  afterEach(() => {
    jest.useRealTimers();
  });

  it('Default placeholder', () => {
    const src = 'https://zos.alipayobjects.com/rmsportal/jkjgkEfvpUPVyRjUImniVslZfWPnJuuZ.png';
    const { container } = render(<Image src={src} placeholder />);

    expect(container.querySelector('.rc-image-placeholder')).toBeFalsy();
    expect(container.querySelector('.rc-image-img-placeholder')).toHaveAttribute('src', src);
  });

  it('Set correct', () => {
    const placeholder = 'placeholder';
    const { container } = render(
      <Image
        src="https://zos.alipayobjects.com/rmsportal/jkjgkEfvpUPVyRjUImniVslZfWPnJuuZ.png"
        placeholder={placeholder}
      />,
    );
    expect(container.querySelector('.rc-image-placeholder').textContent).toBe(placeholder);

    fireEvent.load(container.querySelector('.rc-image-img'));
    act(() => {
      jest.runAllTimers();
    });

    expect(container.querySelector('.rc-image-placeholder')).toBeFalsy();
  });

  it('shows the placeholder again when a cached source changes to a pending one', () => {
    const complete = jest
      .spyOn(HTMLImageElement.prototype, 'complete', 'get')
      .mockReturnValue(true);
    const width = jest
      .spyOn(HTMLImageElement.prototype, 'naturalWidth', 'get')
      .mockReturnValue(100);
    try {
      const { container, rerender } = render(<Image src="cached.jpg" placeholder="Loading" />);
      expect(container.querySelector('.rc-image-placeholder')).toBeNull();
      complete.mockReturnValue(false);
      width.mockReturnValue(0);
      rerender(<Image src="slow.jpg" placeholder="Loading" />);
      expect(container.querySelector('.rc-image-placeholder')).toHaveTextContent('Loading');
      fireEvent.load(container.querySelector('img'));
      expect(container.querySelector('.rc-image-placeholder')).toBeNull();
    } finally {
      complete.mockRestore();
      width.mockRestore();
    }
  });

  it('Hide placeholder when load from cache', () => {
    const domSpy = spyElementPrototypes(HTMLImageElement, {
      complete: {
        get: () => true,
      },
      naturalWidth: {
        get: () => 1004,
      },
      naturalHeight: {
        get: () => 986,
      },
    });

    const { container } = render(
      <Image
        src="https://zos.alipayobjects.com/rmsportal/jkjgkEfvpUPVyRjUImniVslZfWPnJuuZ.png"
        placeholder={<></>}
      />,
    );

    expect(container.querySelector('.rc-image-placeholder')).toBeFalsy();

    domSpy.mockRestore();
  });
});
