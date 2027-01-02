import { useEvent, useLayoutEffect, useSyncState } from '@rc-component/util';
import { useRef, type RefObject } from 'react';
import { flushSync } from 'react-dom';

// Father emits declarations with TypeScript 5.4, before these DOM types were available.
interface PreviewTransition {
  ready: Promise<unknown>;
  finished: Promise<unknown>;
  skipTransition(): void;
}

type TransitionDocument = Document & {
  activeViewTransition?: PreviewTransition | null;
  startViewTransition?: (update: () => void) => PreviewTransition;
};

function isAvailable(img: HTMLImageElement) {
  if (
    !img?.isConnected ||
    !img.complete ||
    !img.naturalWidth ||
    img.checkVisibility?.({ checkOpacity: true, checkVisibilityCSS: true }) === false
  ) {
    return false;
  }

  const { top, left, bottom, right } = img.getBoundingClientRect();
  return (
    Math.max(top, 0) < Math.min(bottom, window.innerHeight) &&
    Math.max(left, 0) < Math.min(right, window.innerWidth)
  );
}

// Let the browser account for ancestor clipping, transforms and containing blocks.
function prepareViewTransition(
  thumb: HTMLImageElement,
  preview: HTMLImageElement | null,
  src: string,
  start: () => VoidFunction | undefined,
  fallback: VoidFunction,
) {
  let image: HTMLImageElement;
  if (!preview) {
    // Auto sizes can select a different resource for the same src after the portal mounts.
    if (thumb.srcset && /^auto(?:\s*,|$)/i.test(thumb.sizes.trim())) return fallback();
    if (src && thumb.getAttribute('src') !== src) {
      image = new Image();
      image.crossOrigin = thumb.crossOrigin;
      image.referrerPolicy = thumb.referrerPolicy;
      if (thumb.sizes) image.sizes = thumb.sizes;
      if (thumb.srcset) image.srcset = thumb.srcset;
      image.src = src;
      if (!image.complete || !image.naturalWidth) return fallback();
    }
  }

  const targets = preview ? [thumb, preview] : [thumb];
  let settled = false;
  let cleanup: VoidFunction;
  const stop = () => {
    settled = true;
    observer.disconnect();
    clearTimeout(timer);
  };
  const finish = (visible: boolean) => {
    if (settled) return;
    stop();
    if (visible && targets.every(isAvailable)) {
      cleanup = start();
    } else {
      fallback();
    }
  };
  const observer = new IntersectionObserver(entries => {
    finish(
      entries.length === targets.length && entries.every(entry => entry.intersectionRatio > 0),
    );
  });
  // Bound the total wait for decoding and the first intersection report.
  const timer = window.setTimeout(() => finish(false), 150);
  const observe = () => {
    if (!settled) targets.forEach(target => observer.observe(target));
  };
  if (image?.decode) {
    image.decode().then(observe, () => finish(false));
  } else {
    observe();
  }

  return () => {
    if (!settled) stop();
    cleanup?.();
  };
}

function setName(node: HTMLElement, name: string) {
  const property = 'view-transition-name';
  const previous = node.style.getPropertyValue(property);
  const priority = node.style.getPropertyPriority(property);
  node.style.setProperty(property, name);
  return () => {
    if (node.style.getPropertyValue(property) === name) {
      node.style.setProperty(property, previous, priority);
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
    thumbnailRef ? { open: requestedOpen, useNativeMotion: false } : null,
  );
  const pending = useRef<PreviewTransition>(null);
  const deferred = useRef<boolean | null>(null);
  const flushDeferred = useEvent(() => {
    // A reversal can be cancelled before the observer changes the displayed state.
    if (deferred.current !== requestedOpen) return;
    deferred.current = null;
    if (getDisplay()?.open === requestedOpen) afterOpenChange?.(requestedOpen);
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

    const doc = document as TransitionDocument;
    const thumb = thumbnailRef.current;
    const fallback = () => setDisplay({ open: requestedOpen, useNativeMotion: false });
    if (
      !display ||
      !doc.startViewTransition ||
      !window.IntersectionObserver ||
      doc.hidden ||
      // Only null guarantees that starting a transition won't cancel another one.
      doc.activeViewTransition !== null ||
      window.matchMedia?.('(prefers-reduced-motion: reduce)').matches ||
      !isAvailable(thumb) ||
      (!requestedOpen && !isAvailable(imgRef.current))
    ) {
      fallback();
      return;
    }

    const runViewTransition = () => {
      // Another transition may have started while waiting for the observer.
      if (doc.activeViewTransition !== null) {
        fallback();
        return;
      }

      const name = `${prefix}-${requestedOpen ? 'expand' : 'collapse'}`;
      // Exclude the rest of the page. The overlay fades independently of the moving image.
      const restoreRoot = setName(doc.documentElement, 'none');
      const mark = (preview: boolean) => {
        if (!preview) return setName(thumb, name);
        // Keep the thumbnail and its cover in place behind the closing preview.
        const restoreThumbnail =
          !requestedOpen && setName(thumb.parentElement, `${prefix}-thumbnail`);
        const restoreOverlay = setName(wrapperRef.current, `${name}-overlay`);
        const restoreImage = setName(imgRef.current, name);
        return () => {
          restoreImage();
          restoreOverlay();
          if (restoreThumbnail) restoreThumbnail();
        };
      };
      let unmark = mark(!requestedOpen);
      const restore = () => {
        unmark();
        restoreRoot();
      };

      let transition: PreviewTransition;
      let committed = false;
      try {
        transition = doc.startViewTransition(() => {
          if (pending.current !== transition) return;
          unmark();
          flushSync(() => setDisplay({ open: requestedOpen, useNativeMotion: true }));
          committed = true;
          if (pending.current !== transition) return;
          if (!isAvailable(thumb) || (requestedOpen && !isAvailable(imgRef.current))) {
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
      const finish = (onFinish: VoidFunction) => {
        if (pending.current !== transition) return;
        pending.current = null;
        restore();
        onFinish();
      };
      transition.ready.catch(() => {
        // A skipped transition can still invoke its update callback later.
        if (!committed) finish(fallback);
      });
      const onFinished = () => finish(flushDeferred);
      transition.finished.then(onFinished, onFinished);
      return () => finish(() => transition.skipTransition());
    };

    return prepareViewTransition(
      thumb,
      requestedOpen ? null : imgRef.current,
      src,
      runViewTransition,
      fallback,
    );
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
      deferred.current = null;
      afterOpenChange?.(visible);
    }
  };

  const display = getDisplay();
  return {
    open: thumbnailRef && display ? display.open : requestedOpen,
    useNativeMotion: !!thumbnailRef && !!display?.useNativeMotion,
    onAfterChange,
  };
}
