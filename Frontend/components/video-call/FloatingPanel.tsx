import {
  useCallback,
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
  type CSSProperties,
  type KeyboardEvent,
  type PointerEvent,
  type ReactNode,
} from "react";

type PanelPoint = {
  x: number;
  y: number;
};

type PanelSize = {
  height: number;
  width: number;
};

type StoredPanelState = {
  position?: PanelPoint;
  size?: PanelSize;
};

type FloatingPanelProps = {
  children: ReactNode;
  className?: string;
  defaultBottom?: number;
  defaultSize?: PanelSize;
  label: string;
  minSize?: PanelSize;
  narrowTop?: number;
  resizable?: boolean;
  storageKey: string;
};

const VIEWPORT_MARGIN = 12;
const KEYBOARD_STEP = 12;
const KEYBOARD_STEP_LARGE = 32;
const DEFAULT_MIN_SIZE: PanelSize = { width: 280, height: 88 };

function clamp(value: number, minimum: number, maximum: number) {
  return Math.min(Math.max(value, minimum), Math.max(minimum, maximum));
}

function clampSize(
  size: PanelSize,
  minimum: PanelSize,
  viewportWidth = window.innerWidth,
  viewportHeight = window.innerHeight,
) {
  return {
    width: clamp(
      size.width,
      Math.min(minimum.width, viewportWidth - VIEWPORT_MARGIN * 2),
      viewportWidth - VIEWPORT_MARGIN * 2,
    ),
    height: clamp(
      size.height,
      Math.min(minimum.height, viewportHeight - VIEWPORT_MARGIN * 2),
      viewportHeight - VIEWPORT_MARGIN * 2,
    ),
  };
}

function clampPosition(
  position: PanelPoint,
  size: PanelSize,
  viewportWidth = window.innerWidth,
  viewportHeight = window.innerHeight,
) {
  return {
    x: clamp(
      position.x,
      VIEWPORT_MARGIN,
      viewportWidth - size.width - VIEWPORT_MARGIN,
    ),
    y: clamp(
      position.y,
      VIEWPORT_MARGIN,
      viewportHeight - size.height - VIEWPORT_MARGIN,
    ),
  };
}

function readStoredState(storageKey: string): StoredPanelState | null {
  try {
    const value = window.sessionStorage.getItem(storageKey);
    return value ? JSON.parse(value) as StoredPanelState : null;
  } catch {
    return null;
  }
}

export function FloatingPanel({
  children,
  className = "",
  defaultBottom = 20,
  defaultSize,
  label,
  minSize = DEFAULT_MIN_SIZE,
  narrowTop,
  resizable = false,
  storageKey,
}: FloatingPanelProps) {
  const panelRef = useRef<HTMLDivElement>(null);
  const positionRef = useRef<PanelPoint | null>(null);
  const sizeRef = useRef<PanelSize | null>(null);
  const dragRef = useRef<{
    pointerId: number;
    startPointer: PanelPoint;
    startPosition: PanelPoint;
  } | null>(null);
  const resizeRef = useRef<{
    pointerId: number;
    startPointer: PanelPoint;
    startSize: PanelSize;
  } | null>(null);
  const narrowModeRef = useRef(
    typeof window !== "undefined" && window.innerWidth <= 820,
  );
  const [position, setPositionState] = useState<PanelPoint | null>(null);
  const [size, setSizeState] = useState<PanelSize | null>(null);
  const defaultHeight = defaultSize?.height;
  const defaultWidth = defaultSize?.width;
  const minHeight = minSize.height;
  const minWidth = minSize.width;

  const setPosition = useCallback((next: PanelPoint) => {
    positionRef.current = next;
    setPositionState(next);
  }, []);

  const setSize = useCallback((next: PanelSize | null) => {
    sizeRef.current = next;
    setSizeState(next);
  }, []);

  const getRenderedSize = useCallback((): PanelSize => {
    const rect = panelRef.current?.getBoundingClientRect();
    return sizeRef.current ?? {
      width: rect?.width ?? minWidth,
      height: rect?.height ?? minHeight,
    };
  }, [minHeight, minWidth]);

  const resetPlacement = useCallback(() => {
    const panel = panelRef.current;
    if (!panel) return;

    const nextSize = resizable &&
        defaultHeight !== undefined &&
        defaultWidth !== undefined
      ? clampSize(
          { height: defaultHeight, width: defaultWidth },
          { height: minHeight, width: minWidth },
        )
      : sizeRef.current;
    if (resizable && nextSize) setSize(nextSize);

    const renderedSize = nextSize ?? {
      width: panel.getBoundingClientRect().width,
      height: panel.getBoundingClientRect().height,
    };
    const useNarrowPlacement =
      narrowTop !== undefined && window.innerWidth <= 820;
    setPosition(clampPosition({
      x: (window.innerWidth - renderedSize.width) / 2,
      y: useNarrowPlacement
        ? narrowTop
        : window.innerHeight - defaultBottom - renderedSize.height,
    }, renderedSize));
  }, [
    defaultBottom,
    defaultHeight,
    defaultWidth,
    minHeight,
    minWidth,
    narrowTop,
    resizable,
    setPosition,
    setSize,
  ]);

  useLayoutEffect(() => {
    const panel = panelRef.current;
    if (!panel) return;

    const stored = readStoredState(storageKey);
    const configuredSize =
      defaultHeight !== undefined && defaultWidth !== undefined
        ? { height: defaultHeight, width: defaultWidth }
        : null;
    const nextSize =
      resizable && (stored?.size || configuredSize)
        ? clampSize(
            stored?.size ?? configuredSize!,
            { height: minHeight, width: minWidth },
          )
        : null;
    if (nextSize) setSize(nextSize);

    const measured = nextSize ?? {
      width: panel.getBoundingClientRect().width,
      height: panel.getBoundingClientRect().height,
    };
    const useNarrowPlacement =
      narrowTop !== undefined && window.innerWidth <= 820;
    const defaultPosition = {
      x: (window.innerWidth - measured.width) / 2,
      y: useNarrowPlacement
        ? narrowTop
        : window.innerHeight - defaultBottom - measured.height,
    };
    setPosition(clampPosition(
      useNarrowPlacement ? defaultPosition : stored?.position ?? defaultPosition,
      measured,
    ));
  }, [
    defaultBottom,
    defaultHeight,
    defaultWidth,
    minHeight,
    minWidth,
    narrowTop,
    resizable,
    setPosition,
    setSize,
    storageKey,
  ]);

  useEffect(() => {
    if (!position) return;
    try {
      window.sessionStorage.setItem(
        storageKey,
        JSON.stringify({
          position,
          size: resizable ? size ?? undefined : undefined,
        } satisfies StoredPanelState),
      );
    } catch {
      // 저장 공간을 사용할 수 없어도 현재 통화의 드래그 동작은 유지합니다.
    }
  }, [position, resizable, size, storageKey]);

  useEffect(() => {
    const keepInsideViewport = () => {
      const currentPosition = positionRef.current;
      if (!currentPosition) return;

      let renderedSize = getRenderedSize();
      if (resizable) {
        renderedSize = clampSize(
          renderedSize,
          { height: minHeight, width: minWidth },
        );
        setSize(renderedSize);
      }
      const isNarrow = window.innerWidth <= 820;
      if (
        narrowTop !== undefined &&
        narrowModeRef.current !== isNarrow
      ) {
        narrowModeRef.current = isNarrow;
        setPosition(clampPosition({
          x: (window.innerWidth - renderedSize.width) / 2,
          y: isNarrow
            ? narrowTop
            : window.innerHeight - defaultBottom - renderedSize.height,
        }, renderedSize));
        return;
      }
      setPosition(clampPosition(currentPosition, renderedSize));
    };

    window.addEventListener("resize", keepInsideViewport);
    return () => window.removeEventListener("resize", keepInsideViewport);
  }, [
    getRenderedSize,
    defaultBottom,
    minHeight,
    minWidth,
    narrowTop,
    resizable,
    setPosition,
    setSize,
  ]);

  const startDrag = (event: PointerEvent<HTMLButtonElement>) => {
    if (event.button !== 0 || !positionRef.current) return;
    event.preventDefault();
    event.stopPropagation();
    event.currentTarget.setPointerCapture(event.pointerId);
    dragRef.current = {
      pointerId: event.pointerId,
      startPointer: { x: event.clientX, y: event.clientY },
      startPosition: positionRef.current,
    };
  };

  const movePanel = (event: PointerEvent<HTMLButtonElement>) => {
    const drag = dragRef.current;
    if (!drag || drag.pointerId !== event.pointerId) return;
    event.preventDefault();
    const renderedSize = getRenderedSize();
    setPosition(clampPosition({
      x: drag.startPosition.x + event.clientX - drag.startPointer.x,
      y: drag.startPosition.y + event.clientY - drag.startPointer.y,
    }, renderedSize));
  };

  const stopDrag = (event: PointerEvent<HTMLButtonElement>) => {
    const drag = dragRef.current;
    if (!drag || drag.pointerId !== event.pointerId) return;
    if (event.currentTarget.hasPointerCapture(event.pointerId)) {
      event.currentTarget.releasePointerCapture(event.pointerId);
    }
    dragRef.current = null;
  };

  const moveWithKeyboard = (event: KeyboardEvent<HTMLButtonElement>) => {
    const current = positionRef.current;
    if (!current) return;
    const step = event.shiftKey ? KEYBOARD_STEP_LARGE : KEYBOARD_STEP;
    const delta = {
      ArrowDown: { x: 0, y: step },
      ArrowLeft: { x: -step, y: 0 },
      ArrowRight: { x: step, y: 0 },
      ArrowUp: { x: 0, y: -step },
    }[event.key];

    if (event.key === "Home") {
      event.preventDefault();
      resetPlacement();
      return;
    }
    if (!delta) return;
    event.preventDefault();
    setPosition(clampPosition({
      x: current.x + delta.x,
      y: current.y + delta.y,
    }, getRenderedSize()));
  };

  const startResize = (event: PointerEvent<HTMLButtonElement>) => {
    if (event.button !== 0) return;
    event.preventDefault();
    event.stopPropagation();
    event.currentTarget.setPointerCapture(event.pointerId);
    resizeRef.current = {
      pointerId: event.pointerId,
      startPointer: { x: event.clientX, y: event.clientY },
      startSize: getRenderedSize(),
    };
  };

  const resizePanel = (event: PointerEvent<HTMLButtonElement>) => {
    const resize = resizeRef.current;
    if (!resize || resize.pointerId !== event.pointerId) return;
    event.preventDefault();
    const nextSize = clampSize({
      width: resize.startSize.width + event.clientX - resize.startPointer.x,
      height: resize.startSize.height + event.clientY - resize.startPointer.y,
    }, { height: minHeight, width: minWidth });
    setSize(nextSize);
    const current = positionRef.current;
    if (current) setPosition(clampPosition(current, nextSize));
  };

  const stopResize = (event: PointerEvent<HTMLButtonElement>) => {
    const resize = resizeRef.current;
    if (!resize || resize.pointerId !== event.pointerId) return;
    if (event.currentTarget.hasPointerCapture(event.pointerId)) {
      event.currentTarget.releasePointerCapture(event.pointerId);
    }
    resizeRef.current = null;
  };

  const resizeWithKeyboard = (event: KeyboardEvent<HTMLButtonElement>) => {
    const currentSize = getRenderedSize();
    const step = event.shiftKey ? KEYBOARD_STEP_LARGE : KEYBOARD_STEP;
    const delta = {
      ArrowDown: { width: 0, height: step },
      ArrowLeft: { width: -step, height: 0 },
      ArrowRight: { width: step, height: 0 },
      ArrowUp: { width: 0, height: -step },
    }[event.key];
    if (!delta) return;
    event.preventDefault();
    const nextSize = clampSize({
      width: currentSize.width + delta.width,
      height: currentSize.height + delta.height,
    }, { height: minHeight, width: minWidth });
    setSize(nextSize);
    const currentPosition = positionRef.current;
    if (currentPosition) {
      setPosition(clampPosition(currentPosition, nextSize));
    }
  };

  const style: CSSProperties = {
    ...(position
      ? { left: position.x, top: position.y }
      : {
          bottom: defaultBottom,
          left: "50%",
          transform: "translateX(-50%)",
        }),
    ...(size ? { height: size.height, width: size.width } : {}),
  };

  return (
    <div
      className={`call-floating-panel${position ? " is-ready" : ""}${resizable ? " is-resizable" : ""}${className ? ` ${className}` : ""}`}
      data-floating-panel={storageKey}
      ref={panelRef}
      style={style}
    >
      <button
        aria-label={`${label} 위치 이동`}
        className="call-floating-drag-handle"
        onDoubleClick={resetPlacement}
        onKeyDown={moveWithKeyboard}
        onPointerCancel={stopDrag}
        onPointerDown={startDrag}
        onPointerMove={movePanel}
        onPointerUp={stopDrag}
        title="드래그해서 이동 · 방향키로 미세 조정 · Home 키로 초기화"
        type="button"
      >
        <svg aria-hidden="true" fill="none" viewBox="0 0 24 24">
          <circle cx="8" cy="8" r="1.25" />
          <circle cx="16" cy="8" r="1.25" />
          <circle cx="8" cy="16" r="1.25" />
          <circle cx="16" cy="16" r="1.25" />
        </svg>
      </button>

      <div className="call-floating-panel-content">{children}</div>

      {resizable && (
        <button
          aria-label={`${label} 크기 조절`}
          className="call-floating-resize-handle"
          onKeyDown={resizeWithKeyboard}
          onPointerCancel={stopResize}
          onPointerDown={startResize}
          onPointerMove={resizePanel}
          onPointerUp={stopResize}
          title="드래그해서 크기 조절 · 방향키로 미세 조정"
          type="button"
        >
          <svg aria-hidden="true" fill="none" viewBox="0 0 24 24">
            <path d="M9 18h9V9" />
            <path d="m12 15 6-6" />
          </svg>
        </button>
      )}
    </div>
  );
}
