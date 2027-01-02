import { useEvent, useLayoutEffect, useSyncState } from '@rc-component/util';
import { useRef, type RefObject } from 'react';
import { flushSync } from 'react-dom';

function isVisible(img: HTMLImageElement) {
  if (
    !img?.isConnected ||
    !img.complete ||
    !img.naturalWidth ||
    img.checkVisibility?.({ checkOpacity: true, checkVisibilityCSS: true }) === false
  ) {
    return false;
  }

  let { top, left, bottom, right } = img.getBoundingClientRect();
  const ancestors: [HTMLElement, CSSStyleDeclaration][] = [];
  let ancestor = img.parentElement;
  while (ancestor) {
    const parent = ancestor;
    const style = getComputedStyle(parent);
    ancestor = parent.parentElement;
    if (style.display === 'contents') continue;

    ancestors.push([parent, style]);
    // Fixed elements escape scrollports between them and their containing block.
    if (style.position === 'fixed') {
      ancestor = parent.offsetParent as HTMLElement | null;
    }
  }

  // Rects lose the sign of a scale. Track axis flips from the outside in so that
  // a mirrored ancestor also reverses the border and scrollbar insets of its descendants.
  let flipX = false;
  let flipY = false;
  for (const [parent, style] of ancestors.reverse()) {
    const { transform, scale, overflow, overflowX, overflowY } = style;
    if (transform && transform !== 'none' && window.DOMMatrixReadOnly) {
      const matrix = new DOMMatrixReadOnly(transform);
      if (matrix.a < 0) flipX = !flipX;
      if (matrix.d < 0) flipY = !flipY;
    }
    if (scale && scale !== 'none') {
      const [sx, sy = sx] = scale.split(' ').map(Number);
      if (sx < 0) flipX = !flipX;
      if (sy < 0) flipY = !flipY;
    }

    // Root transforms affect descendants, but the viewport handles root clipping.
    if (parent === document.body || parent === document.documentElement) continue;

    const clipX = (overflowX || overflow || 'visible') !== 'visible';
    const clipY = (overflowY || overflow || 'visible') !== 'visible';
    if (!clipX && !clipY) continue;

    const rect = parent.getBoundingClientRect();
    // Client dimensions and borders are in layout pixels, while rect is in viewport pixels.
    if (clipX) {
      const scaleX = parent.offsetWidth ? rect.width / parent.offsetWidth : 1;
      const x = flipX
        ? rect.right - (parent.clientLeft + parent.clientWidth) * scaleX
        : rect.left + parent.clientLeft * scaleX;
      left = Math.max(left, x);
      right = Math.min(right, x + parent.clientWidth * scaleX);
    }
    if (clipY) {
      const scaleY = parent.offsetHeight ? rect.height / parent.offsetHeight : 1;
      const y = flipY
        ? rect.bottom - (parent.clientTop + parent.clientHeight) * scaleY
        : rect.top + parent.clientTop * scaleY;
      top = Math.max(top, y);
      bottom = Math.min(bottom, y + parent.clientHeight * scaleY);
    }
  }
  return (
    Math.max(top, 0) < Math.min(bottom, window.innerHeight) &&
    Math.max(left, 0) < Math.min(right, window.innerWidth)
  );
}

function setName(node: HTMLElement, name: string) {
  const previous = node.style.viewTransitionName;
  node.style.viewTransitionName = name;
  return () => {
    if (node.style.viewTransitionName === name) {
      node.style.viewTransitionName = previous;
    }
  };
}

export default function useViewTransition(
  requestedOpen: boolean,
  thumbnailRef: RefObject<HTMLImageElement>,
  imgRef: RefObject<HTMLImageElement>,
  wrapperRef: RefObject<HTMLDivElement>,
  prefix: string,
  src: string,
  afterOpenChange?: (open: boolean) => void,
) {
  // Keep the previous portal state until the browser has captured the outgoing image.
  const [getDisplay, setDisplay] = useSyncState(
    thumbnailRef ? { open: requestedOpen, transitioning: false } : null,
  );
  const pending = useRef<ViewTransition>(null);
  const deferred = useRef<boolean | null>(null);
  const flushDeferred = useEvent(() => {
    const visible = deferred.current;
    deferred.current = null;
    if (visible !== null && visible === requestedOpen) afterOpenChange?.(visible);
  });

  useLayoutEffect(() => {
    // A new image can interrupt the animation without reversing visibility.
    flushDeferred();
    const display = getDisplay();
    if (!thumbnailRef) {
      if (display) setDisplay(null);
      return;
    }
    if (display?.open === requestedOpen) {
      return;
    }

    const thumb = thumbnailRef.current;
    const fallback = () => setDisplay({ open: requestedOpen, transitioning: false });
    if (
      !display ||
      !document.startViewTransition ||
      // Only null guarantees that starting a transition won't cancel another one.
      document.activeViewTransition !== null ||
      window.matchMedia?.('(prefers-reduced-motion: reduce)').matches ||
      !isVisible(thumb) ||
      (!requestedOpen && !isVisible(imgRef.current))
    ) {
      fallback();
      return;
    }

    const start = () => {
      const name = `${prefix}-${requestedOpen ? 'expand' : 'collapse'}`;
      // Exclude the rest of the page. The overlay fades independently of the moving image.
      const restoreRoot = setName(document.documentElement, 'none');
      const mark = (preview: boolean) => {
        // Keep the thumbnail and its cover in place behind the closing preview.
        const restoreThumbnail =
          preview && !requestedOpen && setName(thumb.parentElement, `${prefix}-thumbnail`);
        const restoreOverlay = preview && setName(wrapperRef.current, `${name}-overlay`);
        const restoreImage = setName(preview ? imgRef.current : thumb, name);
        return () => {
          restoreImage();
          if (restoreThumbnail) restoreThumbnail();
          if (restoreOverlay) restoreOverlay();
        };
      };
      let unmark = mark(!requestedOpen);
      const restore = () => {
        unmark();
        restoreRoot();
      };

      let transition: ViewTransition;
      let committed = false;
      try {
        transition = document.startViewTransition(() => {
          if (pending.current !== transition) return;
          unmark();
          flushSync(() => setDisplay({ open: requestedOpen, transitioning: true }));
          committed = true;
          if (pending.current !== transition) return;
          if (!isVisible(thumb) || (requestedOpen && !isVisible(imgRef.current))) {
            transition.skipTransition();
          } else {
            unmark = mark(requestedOpen);
          }
        });
      } catch {
        restore();
        fallback();
        return;
      }
      pending.current = transition;
      transition.ready.catch(() => {
        // A skipped transition can still invoke its update callback later.
        if (pending.current === transition && !committed) {
          pending.current = null;
          restore();
          fallback();
        }
      });
      const finish = () => {
        if (pending.current === transition) {
          restore();
          pending.current = null;
          flushDeferred();
        }
      };
      transition.finished.then(finish, finish);
      return () => {
        if (pending.current === transition) {
          pending.current = null;
          transition.skipTransition();
          restore();
        }
      };
    };

    if (!requestedOpen || !src || thumb.getAttribute('src') === src) return start();

    // Check a separate preview source before mounting the portal without CSSMotion.
    const image = new Image();
    image.crossOrigin = thumb.crossOrigin;
    image.referrerPolicy = thumb.referrerPolicy;
    if (thumb.sizes) image.sizes = thumb.sizes;
    if (thumb.srcset) image.srcset = thumb.srcset;
    image.src = src;
    if (!image.complete || !image.naturalWidth) {
      fallback();
      return;
    }
    if (!image.decode) return start();

    let cancelled = false;
    let cleanup: VoidFunction;
    const timer = window.setTimeout(() => {
      cancelled = true;
      fallback();
    }, 150);
    const onDecoded = (ready: boolean) => {
      if (cancelled) return;
      clearTimeout(timer);
      if (!ready || document.activeViewTransition !== null || !isVisible(thumb)) {
        fallback();
      } else {
        cleanup = start();
      }
    };
    image.decode().then(
      () => onDecoded(true),
      () => onDecoded(false),
    );
    return () => {
      cancelled = true;
      clearTimeout(timer);
      cleanup?.();
    };
  }, [
    requestedOpen,
    thumbnailRef,
    prefix,
    src,
    imgRef,
    wrapperRef,
    getDisplay,
    setDisplay,
    flushDeferred,
  ]);

  const onAfterChange = (visible: boolean) => {
    if (pending.current) {
      deferred.current = visible;
    } else {
      afterOpenChange?.(visible);
    }
  };

  const display = getDisplay();
  return {
    open: thumbnailRef && display ? display.open : requestedOpen,
    transitioning: !!thumbnailRef && !!display?.transitioning,
    onAfterChange,
  };
}
