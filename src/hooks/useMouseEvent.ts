import type React from 'react';
import { useEffect, useRef, useState } from 'react';
import getFixScaleEleTransPosition from '../getFixScaleEleTransPosition';
import { BASE_SCALE_RATIO, WHEEL_MAX_SCALE_RATIO } from '../previewConfig';
import type {
  DispatchZoomChangeFunc,
  TransformType,
  UpdateTransformFunc,
} from './useImageTransform';

function getMouseEventWindows(view: Window): Window[] {
  let outer = view;
  // frameElement is null at the top level and at a cross-origin boundary.
  let parent = outer.frameElement?.ownerDocument.defaultView;
  while (parent) {
    outer = parent;
    parent = outer.frameElement?.ownerDocument.defaultView;
  }

  return outer === view ? [view] : [view, outer];
}

export default function useMouseEvent(
  imgRef: React.MutableRefObject<HTMLImageElement>,
  movable: boolean,
  open: boolean,
  scaleStep: number,
  transform: TransformType,
  updateTransform: UpdateTransformFunc,
  dispatchZoomChange: DispatchZoomChangeFunc,
  wheel: boolean = true,
) {
  const { rotate, scale, x, y } = transform;

  const [isMoving, setMoving] = useState(false);
  const startPositionInfo = useRef({
    diffX: 0,
    diffY: 0,
    transformX: 0,
    transformY: 0,
  });

  const onMouseDown: React.MouseEventHandler<HTMLDivElement> = event => {
    // Only allow main button
    if (!movable || event.button !== 0) return;
    event.preventDefault();
    event.stopPropagation();
    startPositionInfo.current = {
      diffX: event.pageX - x,
      diffY: event.pageY - y,
      transformX: x,
      transformY: y,
    };
    setMoving(true);
  };

  const onMouseMove = (event: MouseEvent) => {
    if (open && isMoving) {
      updateTransform(
        {
          x: event.pageX - startPositionInfo.current.diffX,
          y: event.pageY - startPositionInfo.current.diffY,
        },
        'move',
      );
    }
  };

  const onMouseUp = () => {
    if (open && isMoving) {
      setMoving(false);

      /** No need to restore the position when the picture is not moved, So as not to interfere with the click */
      const { transformX, transformY } = startPositionInfo.current;
      const hasChangedPosition = x !== transformX && y !== transformY;
      if (!hasChangedPosition) return;

      const width = imgRef.current.offsetWidth * scale;
      const height = imgRef.current.offsetHeight * scale;
      // eslint-disable-next-line @typescript-eslint/no-shadow
      const { left, top } = imgRef.current.getBoundingClientRect();
      const isRotate = rotate % 180 !== 0;

      const fixState = getFixScaleEleTransPosition(
        isRotate ? height : width,
        isRotate ? width : height,
        left,
        top,
      );

      if (fixState) {
        updateTransform({ ...fixState }, 'dragRebound');
      }
    }
  };

  const onWheel = (event: React.WheelEvent<HTMLImageElement>) => {
    if (!open || !wheel || event.deltaY == 0) return;
    // Scale ratio depends on the deltaY size
    const scaleRatio = Math.abs(event.deltaY / 100);
    // Limit the maximum scale ratio
    const mergedScaleRatio = Math.min(scaleRatio, WHEEL_MAX_SCALE_RATIO);
    // Scale the ratio each time
    let ratio = BASE_SCALE_RATIO + mergedScaleRatio * scaleStep;
    if (event.deltaY > 0) {
      ratio = BASE_SCALE_RATIO / ratio;
    }
    dispatchZoomChange(ratio, 'wheel', event.clientX, event.clientY);
  };

  useEffect(() => {
    if (!movable) return;

    const targets = getMouseEventWindows(window);
    targets.forEach(target => {
      target.addEventListener('mouseup', onMouseUp);
      target.addEventListener('mousemove', onMouseMove);
    });

    return () => {
      targets.forEach(target => {
        target.removeEventListener('mouseup', onMouseUp);
        target.removeEventListener('mousemove', onMouseMove);
      });
    };
  }, [open, isMoving, x, y, rotate, movable]);

  return {
    isMoving,
    onMouseDown,
    onMouseMove,
    onMouseUp,
    onWheel,
  };
}
