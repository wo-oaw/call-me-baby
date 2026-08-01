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
};

type FloatingPanelProps = {
  children: ReactNode;
  className?: string;
  contained?: boolean;
  defaultBottom?: number;
  defaultSize?: PanelSize;
  label: string;
  narrowTop?: number;
  storageKey: string;
};

const VIEWPORT_MARGIN = 12;
const KEYBOARD_STEP = 12;
const KEYBOARD_STEP_LARGE = 32;

function clamp(value: number, minimum: number, maximum: number) {
  return Math.min(Math.max(value, minimum), Math.max(minimum, maximum));
}

function clampSize(
  size: PanelSize,
  viewportWidth = window.innerWidth,
  viewportHeight = window.innerHeight,
) {
  return {
    width: Math.min(size.width, viewportWidth - VIEWPORT_MARGIN * 2),
    height: Math.min(size.height, viewportHeight - VIEWPORT_MARGIN * 2),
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

function isInteractiveTarget(target: EventTarget | null) {
  return target instanceof Element && Boolean(
    target.closest(
      "button, a, input, textarea, select, option, [role='button'], [role='slider'], [data-floating-no-drag]",
    ),
  );
}

export function FloatingPanel({
  children,
  className = "",
  contained = false,
  defaultBottom = 20,
  defaultSize,
  label,
  narrowTop,
  storageKey,
}: FloatingPanelProps) {
  const panelRef = useRef<HTMLDivElement>(null);
  const positionRef = useRef<PanelPoint | null>(null);
  const dragRef = useRef<{
    pointerId: number;
    startPointer: PanelPoint;
    startPosition: PanelPoint;
  } | null>(null);
  const narrowModeRef = useRef(
    typeof window !== "undefined" && window.innerWidth <= 820,
  );
  const [position, setPositionState] = useState<PanelPoint | null>(null);
  const [dragging, setDragging] = useState(false);

  const setPosition = useCallback((next: PanelPoint) => {
    positionRef.current = next;
    setPositionState(next);
  }, []);

  const getRenderedSize = useCallback((): PanelSize => {
    const rect = panelRef.current?.getBoundingClientRect();
    const measured = {
      width: rect?.width || defaultSize?.width || 0,
      height: rect?.height || defaultSize?.height || 0,
    };
    return clampSize(measured);
  }, [defaultSize?.height, defaultSize?.width]);

  const getDefaultPosition = useCallback((size: PanelSize) => {
    const useNarrowPlacement =
      narrowTop !== undefined && window.innerWidth <= 820;
    return clampPosition({
      x: (window.innerWidth - size.width) / 2,
      y: useNarrowPlacement
        ? narrowTop
        : window.innerHeight - defaultBottom - size.height,
    }, size);
  }, [defaultBottom, narrowTop]);

  const resetPlacement = useCallback(() => {
    const panel = panelRef.current;
    if (!panel) return;
    setPosition(getDefaultPosition(getRenderedSize()));
  }, [getDefaultPosition, getRenderedSize, setPosition]);

  useLayoutEffect(() => {
    if (contained) return;

    const stored = readStoredState(storageKey);
    const measured = getRenderedSize();
    const useNarrowPlacement =
      narrowTop !== undefined && window.innerWidth <= 820;
    setPosition(
      useNarrowPlacement || !stored?.position
        ? getDefaultPosition(measured)
        : clampPosition(stored.position, measured),
    );
  }, [
    getDefaultPosition,
    getRenderedSize,
    narrowTop,
    setPosition,
    storageKey,
    contained,
  ]);

  useEffect(() => {
    if (contained) return;

    if (!position) return;
    try {
      window.sessionStorage.setItem(
        storageKey,
        JSON.stringify({ position } satisfies StoredPanelState),
      );
    } catch {
      // 저장 공간을 사용할 수 없어도 현재 통화의 드래그는 계속 동작합니다.
    }
  }, [contained, position, storageKey]);

  useEffect(() => {
    const keepInsideViewport = () => {
      const currentPosition = positionRef.current;
      if (!currentPosition) return;

      const renderedSize = getRenderedSize();
      const isNarrow = window.innerWidth <= 820;
      if (narrowTop !== undefined && narrowModeRef.current !== isNarrow) {
        narrowModeRef.current = isNarrow;
        setPosition(getDefaultPosition(renderedSize));
        return;
      }
      setPosition(clampPosition(currentPosition, renderedSize));
    };

    window.addEventListener("resize", keepInsideViewport);
    return () => window.removeEventListener("resize", keepInsideViewport);
  }, [contained, getDefaultPosition, getRenderedSize, narrowTop, setPosition]);

  const startDrag = (event: PointerEvent<HTMLDivElement>) => {
    if (
      event.button !== 0 ||
      !positionRef.current ||
      isInteractiveTarget(event.target)
    ) {
      return;
    }
    event.preventDefault();
    event.currentTarget.setPointerCapture(event.pointerId);
    dragRef.current = {
      pointerId: event.pointerId,
      startPointer: { x: event.clientX, y: event.clientY },
      startPosition: positionRef.current,
    };
    setDragging(true);
  };

  const movePanel = (event: PointerEvent<HTMLDivElement>) => {
    const drag = dragRef.current;
    if (!drag || drag.pointerId !== event.pointerId) return;
    event.preventDefault();
    setPosition(clampPosition({
      x: drag.startPosition.x + event.clientX - drag.startPointer.x,
      y: drag.startPosition.y + event.clientY - drag.startPointer.y,
    }, getRenderedSize()));
  };

  const stopDrag = (event: PointerEvent<HTMLDivElement>) => {
    const drag = dragRef.current;
    if (!drag || drag.pointerId !== event.pointerId) return;
    dragRef.current = null;
    setDragging(false);
    if (event.currentTarget.hasPointerCapture(event.pointerId)) {
      event.currentTarget.releasePointerCapture(event.pointerId);
    }
  };

  const moveWithKeyboard = (event: KeyboardEvent<HTMLDivElement>) => {
    if (event.currentTarget !== event.target) return;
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

  const style: CSSProperties = {
    ...(!contained && position
      ? { left: position.x, top: position.y }
      : !contained
        ? {
            bottom: defaultBottom,
            left: "50%",
            transform: "translateX(-50%)",
          }
        : {}),
    ...(!contained && defaultSize ? clampSize(defaultSize) : {}),
  };

  return (
    <div
      aria-label={`${label} 위치 이동 영역`}
      className={`call-floating-panel${position || contained ? " is-ready" : ""}${contained ? " is-contained" : ""}${dragging ? " is-dragging" : ""}${className ? ` ${className}` : ""}`}
      data-floating-panel={storageKey}
      onDoubleClick={(event) => {
        if (!isInteractiveTarget(event.target)) resetPlacement();
      }}
      onKeyDown={moveWithKeyboard}
      onLostPointerCapture={stopDrag}
      onPointerCancel={stopDrag}
      onPointerDown={startDrag}
      onPointerMove={movePanel}
      onPointerUp={stopDrag}
      ref={panelRef}
      role="group"
      style={style}
      tabIndex={0}
      title="빈 공간을 드래그해 이동 · 더블 클릭 또는 Home 키로 원래 위치"
    >
      <div className="call-floating-panel-content">{children}</div>
    </div>
  );
}
