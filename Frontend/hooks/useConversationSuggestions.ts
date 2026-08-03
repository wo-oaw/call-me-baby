// 실시간 대화 추천 상태 관리

import { useCallback, useEffect, useRef, useState } from "react";
import {
  getConversationSuggestions,
  markConversationSuggestionExposed,
  streamConversationSuggestions,
  updateConversationSuggestion,
  type ConversationSuggestion,
} from "../api/conversationSuggestions";

const RECONNECT_DELAYS = [500, 1_000, 2_000, 5_000] as const;

// 추천 목록 병합
function mergeSuggestions(
  current: ConversationSuggestion[],
  incoming: ConversationSuggestion[],
) {
  const merged = new Map(current.map((item) => [item.suggestionId, item]));
  incoming
    .filter((item) => item.status === "AVAILABLE")
    .forEach((item) => merged.set(item.suggestionId, item));
  return Array.from(merged.values()).filter(
    (item) => item.status === "AVAILABLE",
  );
}

// 중단 가능한 재연결 대기
function waitForReconnect(delay: number, signal: AbortSignal) {
  return new Promise<void>((resolve) => {
    if (signal.aborted) {
      resolve();
      return;
    }
    const timer = window.setTimeout(resolve, delay);
    signal.addEventListener(
      "abort",
      () => {
        window.clearTimeout(timer);
        resolve();
      },
      { once: true },
    );
  });
}

// 실시간 대화 추천 관리
export function useConversationSuggestions(
  callRoomId: number | undefined,
  enabled: boolean,
) {
  const [suggestions, setSuggestions] = useState<ConversationSuggestion[]>([]);
  const [loading, setLoading] = useState(enabled);
  const [acting, setActing] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const exposureRequestsRef = useRef(
    new Map<string, Promise<ConversationSuggestion>>(),
  );

  useEffect(() => {
    if (!enabled || !callRoomId) {
      setSuggestions([]);
      setLoading(false);
      setError(null);
      return;
    }

    const controller = new AbortController();

    // 추천 목록 동기화
    const synchronize = async () => {
      const items = await getConversationSuggestions(callRoomId);
      if (!controller.signal.aborted) {
        setSuggestions(items.filter((item) => item.status === "AVAILABLE"));
        setError(null);
        setLoading(false);
      }
    };

    // 추천 스트림 재연결
    const connect = async () => {
      let retryIndex = 0;
      while (!controller.signal.aborted) {
        try {
          await streamConversationSuggestions(
            callRoomId,
            {
              onConnected: synchronize,
              onSuggestion: (suggestion) => {
                setSuggestions((current) =>
                  mergeSuggestions(current, [suggestion]),
                );
                setError(null);
                setLoading(false);
              },
            },
            controller.signal,
          );
          retryIndex = 0;
        } catch (streamError) {
          if (controller.signal.aborted) break;
          setError(
            streamError instanceof Error
              ? streamError.message
              : "대화 추천 연결을 다시 시도하고 있어요.",
          );
          setLoading(false);
        }

        if (controller.signal.aborted) break;
        try {
          await synchronize();
        } catch {
          setLoading(false);
        }
        const delay = RECONNECT_DELAYS[
          Math.min(retryIndex, RECONNECT_DELAYS.length - 1)
        ];
        retryIndex += 1;
        await waitForReconnect(delay, controller.signal);
      }
    };

    setLoading(true);
    void connect();
    return () => controller.abort();
  }, [callRoomId, enabled]);

  // 추천 노출 보장
  const exposeSuggestion = useCallback(
    async (suggestion: ConversationSuggestion) => {
      if (!callRoomId) return suggestion;
      const existing = exposureRequestsRef.current.get(
        suggestion.suggestionId,
      );
      if (existing) return existing;

      const request = markConversationSuggestionExposed(
        callRoomId,
        suggestion.suggestionId,
      ).catch((exposureError) => {
        exposureRequestsRef.current.delete(suggestion.suggestionId);
        setError(
          exposureError instanceof Error
            ? exposureError.message
            : "대화 추천 노출을 기록하지 못했어요.",
        );
        throw exposureError;
      });
      exposureRequestsRef.current.set(suggestion.suggestionId, request);
      return request;
    },
    [callRoomId],
  );

  // 추천 결정 반영
  const decideSuggestion = useCallback(
    async (
      suggestion: ConversationSuggestion,
      status: "SELECTED" | "HIDDEN",
    ) => {
      if (!callRoomId || acting) return false;
      setActing(true);
      setError(null);
      try {
        await exposeSuggestion(suggestion);
        await updateConversationSuggestion(
          callRoomId,
          suggestion.suggestionId,
          status,
        );
        setSuggestions((current) =>
          current.filter(
            (item) => item.suggestionId !== suggestion.suggestionId,
          ),
        );
        return true;
      } catch (decisionError) {
        setError(
          decisionError instanceof Error
            ? decisionError.message
            : "대화 추천 상태를 바꾸지 못했어요.",
        );
        return false;
      } finally {
        setActing(false);
      }
    },
    [acting, callRoomId, exposeSuggestion],
  );

  return {
    suggestions,
    currentSuggestion: suggestions[0] ?? null,
    loading,
    acting,
    error,
    exposeSuggestion,
    decideSuggestion,
  };
}
