import { spyElementPrototypes } from '@rc-component/util';
import { act, fireEvent, render } from '@testing-library/react';
import React from 'react';
import Image from '../src';

describe('Touch Events', () => {
  beforeEach(() => {
    jest.useFakeTimers();
  });

  afterEach(() => {
    jest.useRealTimers();
  });

  it('touch move', () => {
    const { container } = render(
      <Image src="https://zos.alipayobjects.com/rmsportal/jkjgkEfvpUPVyRjUImniVslZfWPnJuuZ.png" />,
    );

    fireEvent.click(container.querySelector('.rc-image'));

    const previewImgDom = document.querySelector<HTMLImageElement>('.rc-image-preview-img');

    fireEvent.touchStart(previewImgDom, {
      touches: [{ clientX: 0, clientY: 0 }],
    });
    fireEvent.touchMove(previewImgDom, {
      touches: [{ clientX: 50, clientY: 50 }],
    });

    act(() => {
      jest.runAllTimers();
    });

    expect(previewImgDom).toHaveStyle({
      transform: 'translate3d(50px, 50px, 0) scale3d(1, 1, 1) rotate(0deg)',
      // Disable transition during image movement
      transitionDuration: '0s',
    });

    fireEvent.touchEnd(previewImgDom);

    act(() => {
      jest.runAllTimers();
    });

    // Correct the position when the image moves out of the current window
    expect(previewImgDom).toHaveStyle({
      transform: 'translate3d(0px, 0px, 0) scale3d(1, 1, 1) rotate(0deg)',
    });
    expect(previewImgDom.style.transitionDuration).toBe('');
  });

  it('touch zoom', () => {
    const { container } = render(
      <Image src="https://zos.alipayobjects.com/rmsportal/jkjgkEfvpUPVyRjUImniVslZfWPnJuuZ.png" />,
    );

    fireEvent.click(container.querySelector('.rc-image'));

    const previewImgDom = document.querySelector<HTMLImageElement>('.rc-image-preview-img');

    fireEvent.touchStart(previewImgDom, {
      touches: [
        { clientX: 40, clientY: 40 },
        { clientX: 60, clientY: 60 },
      ],
    });
    fireEvent.touchMove(previewImgDom, {
      touches: [
        { clientX: 30, clientY: 30 },
        { clientX: 70, clientY: 70 },
      ],
    });

    act(() => {
      jest.runAllTimers();
    });

    expect(previewImgDom).toHaveStyle({
      transform: 'translate3d(-50px, -50px, 0) scale3d(2, 2, 1) rotate(0deg)',
      // Disable transition during image zooming
      transitionDuration: '0s',
    });

    fireEvent.touchEnd(previewImgDom);

    expect(previewImgDom).toHaveStyle({
      transform: 'translate3d(-50px, -50px, 0) scale3d(2, 2, 1) rotate(0deg)',
    });
    expect(previewImgDom.style.transitionDuration).toBe('');
  });

  it.each([
    { when: 'at the start', start: 0, move: 10 },
    { when: 'during the gesture', start: 10, move: 0 },
  ])('continues zooming when touches coincide $when', ({ start, move }) => {
    const { container } = render(<Image src="test.png" />);
    fireEvent.click(container.querySelector('.rc-image'));
    const img = document.querySelector('.rc-image-preview-img');
    const touches = (offset: number) => [
      { clientX: 50 - offset, clientY: 50 },
      { clientX: 50 + offset, clientY: 50 },
    ];

    fireEvent.touchStart(img, { touches: touches(start) });
    fireEvent.touchMove(img, { touches: touches(move) });
    act(() => {
      jest.runAllTimers();
    });
    expect(img).toHaveStyle({
      transform: 'translate3d(0px, 0px, 0) scale3d(1, 1, 1) rotate(0deg)',
    });

    fireEvent.touchMove(img, { touches: touches(20) });
    act(() => {
      jest.runAllTimers();
    });
    expect(img).toHaveStyle({
      transform: 'translate3d(-50px, -50px, 0) scale3d(2, 2, 1) rotate(0deg)',
    });
  });

  it('Calculation of the center point during image scaling', () => {
    const imgEleMock = spyElementPrototypes(HTMLImageElement, {
      width: { get: () => 375 },
      height: { get: () => 368 },
      offsetWidth: { get: () => 375 },
      offsetHeight: { get: () => 368 },
      offsetLeft: { get: () => 0 },
      offsetTop: { get: () => 149 },
    });

    const { container } = render(
      <Image src="https://zos.alipayobjects.com/rmsportal/jkjgkEfvpUPVyRjUImniVslZfWPnJuuZ.png" />,
    );

    fireEvent.click(container.querySelector('.rc-image'));

    const previewImgDom = document.querySelector('.rc-image-preview-img');

    fireEvent.touchStart(previewImgDom, {
      touches: [
        { clientX: 40, clientY: 40 },
        { clientX: 60, clientY: 60 },
      ],
    });
    fireEvent.touchMove(previewImgDom, {
      touches: [
        { clientX: 10, clientY: 10 },
        { clientX: 70, clientY: 70 },
      ],
    });

    act(() => {
      jest.runAllTimers();
    });

    expect(previewImgDom).toHaveStyle({
      transform: 'translate3d(265px, 556px, 0) scale3d(3, 3, 1) rotate(0deg)',
    });

    // Cover the test when the movement distance of both points is 0
    fireEvent.touchMove(previewImgDom, {
      touches: [
        { clientX: 10, clientY: 10 },
        { clientX: 70, clientY: 70 },
      ],
    });

    imgEleMock.mockRestore();
  });

  it('The scale needs to be reset when the image is scaled to less than minScale', () => {
    const { container } = render(
      <Image src="https://zos.alipayobjects.com/rmsportal/jkjgkEfvpUPVyRjUImniVslZfWPnJuuZ.png" />,
    );

    fireEvent.click(container.querySelector('.rc-image'));

    const previewImgDom = document.querySelector('.rc-image-preview-img');

    // The scale needs to be reset when the image is scaled to less than minScale
    fireEvent.touchStart(previewImgDom, {
      touches: [
        { clientX: 20, clientY: 40 },
        { clientX: 20, clientY: 60 },
      ],
    });
    fireEvent.touchMove(previewImgDom, {
      touches: [
        { clientX: 20, clientY: 45 },
        { clientX: 20, clientY: 55 },
      ],
    });

    act(() => {
      jest.runAllTimers();
    });

    fireEvent.touchEnd(previewImgDom);

    act(() => {
      jest.runAllTimers();
    });

    expect(previewImgDom).toHaveStyle({
      transform: 'translate3d(0px, 0px, 0) scale3d(1, 1, 1) rotate(0deg)',
    });
  });
});

describe('Window touchmove preventDefault', () => {
  const dispatchTouchMove = (cancelable: boolean) => {
    const event = new Event('touchmove', { bubbles: true, cancelable });
    const preventDefaultSpy = jest.spyOn(event, 'preventDefault');
    window.dispatchEvent(event);
    return { event, preventDefaultSpy };
  };

  it('prevents cancelable touchmove while preview is open', () => {
    const { container } = render(
      <Image src="https://zos.alipayobjects.com/rmsportal/jkjgkEfvpUPVyRjUImniVslZfWPnJuuZ.png" />,
    );

    fireEvent.click(container.querySelector('.rc-image'));

    const { event, preventDefaultSpy } = dispatchTouchMove(true);

    expect(preventDefaultSpy).toHaveBeenCalledTimes(1);
    expect(event.defaultPrevented).toBe(true);
  });

  it('does not call preventDefault on non-cancelable touchmove', () => {
    const { container } = render(
      <Image src="https://zos.alipayobjects.com/rmsportal/jkjgkEfvpUPVyRjUImniVslZfWPnJuuZ.png" />,
    );

    fireEvent.click(container.querySelector('.rc-image'));

    const { preventDefaultSpy } = dispatchTouchMove(false);

    expect(preventDefaultSpy).not.toHaveBeenCalled();
  });

  it('does not prevent touchmove when preview is closed', () => {
    render(
      <Image src="https://zos.alipayobjects.com/rmsportal/jkjgkEfvpUPVyRjUImniVslZfWPnJuuZ.png" />,
    );

    const { event, preventDefaultSpy } = dispatchTouchMove(true);

    expect(preventDefaultSpy).not.toHaveBeenCalled();
    expect(event.defaultPrevented).toBe(false);
  });

  it('does not prevent touchmove when preview is not movable', () => {
    const { container } = render(
      <Image
        src="https://zos.alipayobjects.com/rmsportal/jkjgkEfvpUPVyRjUImniVslZfWPnJuuZ.png"
        preview={{ movable: false }}
      />,
    );

    fireEvent.click(container.querySelector('.rc-image'));

    const { event, preventDefaultSpy } = dispatchTouchMove(true);

    expect(preventDefaultSpy).not.toHaveBeenCalled();
    expect(event.defaultPrevented).toBe(false);
  });
});
