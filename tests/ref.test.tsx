import { act, render } from '@testing-library/react';
import React from 'react';
import Image from '../src';
import type { ImageRef } from '../src';

jest.mock('../src/util', () => {
  const { isImageValid, ...rest } = jest.requireActual('../src/util');

  return {
    ...rest,
    isImageValid: (url: string) => Promise.resolve(url !== 'error'),
  };
});

const src = 'https://zos.alipayobjects.com/rmsportal/jkjgkEfvpUPVyRjUImniVslZfWPnJuuZ.png';

describe('Ref', () => {
  it('should expose the root element as nativeElement', () => {
    const ref = React.createRef<ImageRef>();
    const { container } = render(<Image ref={ref} src={src} />);

    expect(ref.current?.nativeElement).toBe(container.querySelector('.rc-image'));
  });

  it('should support callback ref', () => {
    let instance: ImageRef | null = null;
    const { container } = render(
      <Image
        ref={node => {
          instance = node;
        }}
        src={src}
        preview={false}
      />,
    );

    expect(instance?.nativeElement).toBe(container.querySelector('.rc-image'));
  });

  it('should keep nativeElement on the root in the error state', async () => {
    const ref = React.createRef<ImageRef>();
    const { container } = render(<Image ref={ref} src="error" fallback={src} />);

    await act(async () => {
      await Promise.resolve();
    });

    expect(container.querySelector('.rc-image-error')).toBeTruthy();
    expect(ref.current?.nativeElement).toBe(container.querySelector('.rc-image'));
  });

  it('should keep the same handle across re-renders', () => {
    const ref = React.createRef<ImageRef>();
    const { rerender } = render(<Image ref={ref} src={src} />);
    const first = ref.current;

    rerender(<Image ref={ref} src={src} alt="changed" />);

    expect(ref.current).toBe(first);
  });

  it('should not loop when a callback ref stores the handle in state', () => {
    let renders = 0;
    const Demo = () => {
      const [, setHandle] = React.useState<ImageRef | null>(null);
      renders += 1;
      return <Image ref={setHandle} src={src} preview={false} />;
    };

    render(<Demo />);

    expect(renders).toBeLessThan(5);
  });
});
