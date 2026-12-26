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

  it('reports only thumbnail loads with the image as currentTarget', () => {
    const targets: HTMLImageElement[] = [];
    const captures: HTMLImageElement[] = [];
    const { container } = render(
      <Image
        src="photo.png"
        placeholder={<img src="placeholder.png" alt="" />}
        onLoadCapture={event => captures.push(event.currentTarget)}
        onLoad={event => targets.push(event.currentTarget)}
      />,
    );
    const image = container.querySelector('.rc-image-img');

    fireEvent.load(container.querySelector('.rc-image-placeholder img'));
    expect(targets).toEqual([]);
    expect(captures).toEqual([]);

    fireEvent.load(image);
    expect(targets).toEqual([image]);
    expect(captures).toEqual([image]);
    expect(container.querySelector('.rc-image-placeholder')).toBeNull();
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
