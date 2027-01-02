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
  const { width, height, top, left, bottom, right } = img.getBoundingClientRect();
  return (
    width > 0 &&
    height > 0 &&
    bottom > 0 &&
    right > 0 &&
    top < window.innerHeight &&
    left < window.innerWidth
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
  const notify = useEvent(afterOpenChange);
  const deferred = useRef<() => void>(null);

  useLayoutEffect(() => {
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
      document.activeViewTransition ||
      window.matchMedia?.('(prefers-reduced-motion: reduce)').matches ||
      !isVisible(thumb) ||
      (!requestedOpen && !isVisible(imgRef.current))
    ) {
      fallback();
      return;
    }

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
      transition = document.startViewTransition(async () => {
        if (pending.current !== transition) return;
        unmark();
        flushSync(() => setDisplay({ open: requestedOpen, transitioning: true }));
        committed = true;
        const image = imgRef.current;
        if (requestedOpen && image && !image.complete) {
          // A different preview source may need decoding. Bound the time rendering is paused.
          await Promise.race([
            image.decode().catch(() => undefined),
            new Promise(resolve => setTimeout(resolve, 150)),
          ]);
        }
        if (pending.current !== transition) return;
        if (!isVisible(thumb) || (requestedOpen && !isVisible(image))) {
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
        deferred.current?.();
        deferred.current = null;
      }
    };
    transition.finished.then(finish, finish);
    return () => {
      if (pending.current === transition) {
        deferred.current = null;
        transition.skipTransition();
        finish();
      }
    };
  }, [requestedOpen, thumbnailRef, prefix, src, imgRef, wrapperRef, getDisplay, setDisplay]);

  const onAfterChange = (visible: boolean) => {
    if (pending.current) {
      deferred.current = () => notify(visible);
    } else {
      notify(visible);
    }
  };

  const display = getDisplay();
  return {
    open: thumbnailRef && display ? display.open : requestedOpen,
    transitioning: !!thumbnailRef && !!display?.transitioning,
    onAfterChange,
  };
}
