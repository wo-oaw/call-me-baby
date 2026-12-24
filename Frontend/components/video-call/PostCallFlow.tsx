import { useEffect, useMemo, useRef, useState } from "react";
import {
  getChildInterests,
  getInterestOptions,
  replaceChildInterests,
  type InterestOption,
} from "../../api/children";
import {
  decidePostCallInterestAnalysis,
  dismissPostCallInterestAnalysis,
  getPostCallInterestAnalysis,
  type PostCallInterestAnalysisStatus,
} from "../../api/callRooms";
import postCallCharacter from "../../assets/video-call/post-call/friends.png";
import memoSavedImage from "../../assets/video-call/post-call/memo-saved.webp";
import { MAX_MEMO_LENGTH } from "../../constants/textLimits";
import {
  DiaryApiError,
  getAllDiaries,
  requestDiaryGeneration,
  saveDiaryMemo,
} from "../../api/diaries";
import { ConfirmModal } from "../common/ConfirmModal";
import { InterestPickerModal } from "../common/InterestPickerModal";

type PostCallFlowProps = {
  callRoomId?: number;
  childId?: number;
  childName: string;
  diaryId?: number | null;
  onComplete: () => void;
  onViewDiary: () => void;
};

const MAX_INTERESTS = 5;
const CALL_TOO_SHORT_MESSAGE =
  "통화가 1분 미만이어서 그림일기를 생성하지 않았습니다.";

// 짧은 통화 오류 확인
function isCallTooShortError(error: unknown): error is DiaryApiError {
  return (
    error instanceof DiaryApiError &&
    (error.status === 400 || error.status === 422) &&
    error.code === "CALL_TOO_SHORT"
  );
}
// 통화 후 메모와 관심사 처리
export function PostCallFlow({
  callRoomId,
  childId,
  childName,
  diaryId = null,
  onComplete,
  onViewDiary,
}: PostCallFlowProps) {
  const [memo, setMemo] = useState("");
  const [interestModalOpen, setInterestModalOpen] = useState(false);
  const [interestOptions, setInterestOptions] = useState<InterestOption[]>([]);
  const [suggestedInterests, setSuggestedInterests] = useState<InterestOption[]>([]);
  const [activeInterestIds, setActiveInterestIds] = useState<number[]>([]);
  const [selectedInterests, setSelectedInterests] = useState<number[]>([]);
  const [analysisCandidateIds, setAnalysisCandidateIds] = useState<number[]>([]);
  const [analysisStatus, setAnalysisStatus] =
    useState<PostCallInterestAnalysisStatus | null>(null);
  const [catalogReady, setCatalogReady] = useState(false);
  const [interestError, setInterestError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [saveError, setSaveError] = useState<string | null>(null);
  const [saved, setSaved] = useState(false);
  const [callTooShortOpen, setCallTooShortOpen] = useState(false);
  const analysisFinalizedRef = useRef(false);
  const analysisTerminal = analysisStatus === "SUCCEEDED" || analysisStatus === "FAILED";
  const interestsLoading = !catalogReady || !analysisTerminal;
  const interestsReady = catalogReady && analysisTerminal;
  const displayedInterests = useMemo(() => {
    const optionsById = new Map(
      interestOptions.map((interest) => [interest.id, interest]),
    );
    const displayedIds = [
      ...suggestedInterests.map((interest) => interest.id),
      ...selectedInterests,
    ];
    return Array.from(new Set(displayedIds))
      .map((interestId) => optionsById.get(interestId))
      .filter((interest): interest is InterestOption => Boolean(interest));
  }, [interestOptions, selectedInterests, suggestedInterests]);

  useEffect(() => {
    let cancelled = false;

    // 관심사 기본 데이터 조회
    const loadInterests = async () => {
      setCatalogReady(false);
      setInterestError(null);

      try {
        const [catalog, childInterests] = await Promise.all([
          getInterestOptions(),
          childId ? getChildInterests(childId) : Promise.resolve([]),
        ]);
        if (cancelled) return;

        setInterestOptions(catalog);
        setActiveInterestIds(
          childInterests
            .filter((interest) => interest.status === "ACTIVE")
            .map((interest) => interest.id),
        );
      } catch (error) {
        if (!cancelled) {
          setInterestError(
            error instanceof Error
              ? error.message
              : "관심사를 불러오지 못했어요.",
          );
        }
      } finally {
        if (!cancelled) setCatalogReady(true);
      }
    };

    void loadInterests();
    return () => {
      cancelled = true;
    };
  }, [childId]);

  useEffect(() => {
    let cancelled = false;
    let pollTimer: ReturnType<typeof setTimeout> | undefined;

    if (!callRoomId) {
      setAnalysisStatus("FAILED");
      setInterestError("통화 정보를 확인하지 못해 관심사 분석을 조회할 수 없어요.");
      return () => undefined;
    }

    // 통화별 관심사 분석 상태 조회
    const pollAnalysis = async () => {
      try {
        const analysis = await getPostCallInterestAnalysis(callRoomId);
        if (cancelled) return;

        setAnalysisStatus(analysis.status);
        analysisFinalizedRef.current = analysis.reviewed || analysis.dismissed;
        if (analysis.status === "SUCCEEDED") {
          setSuggestedInterests(
            analysis.candidates.map((candidate) => ({
              id: candidate.interestId,
              name: candidate.name,
              category: candidate.category,
            })),
          );
          setAnalysisCandidateIds(
            analysis.candidates.map((candidate) => candidate.interestId),
          );
          setInterestError(null);
          return;
        }
        if (analysis.status === "FAILED") {
          setSuggestedInterests([]);
          setAnalysisCandidateIds([]);
          setInterestError(null);
          return;
        }
        pollTimer = setTimeout(() => void pollAnalysis(), 1000);
      } catch (error) {
        if (cancelled) return;
        setInterestError(
          error instanceof Error
            ? error.message
            : "관심사 분석 상태를 확인하지 못했어요.",
        );
        pollTimer = setTimeout(() => void pollAnalysis(), 2000);
      }
    };

    void pollAnalysis();
    return () => {
      cancelled = true;
      if (pollTimer) clearTimeout(pollTimer);
    };
  }, [callRoomId]);

  useEffect(() => {
    if (!callRoomId) return () => undefined;

    // 페이지 이탈 후보 정리
    const handlePageHide = () => {
      if (!analysisFinalizedRef.current) {
        void dismissPostCallInterestAnalysis(callRoomId, true);
      }
    };
    window.addEventListener("pagehide", handlePageHide);
    return () => window.removeEventListener("pagehide", handlePageHide);
  }, [callRoomId]);

  // 관심사 선택 전환
  const toggleSuggestedInterest = (interestId: number) => {
    setSelectedInterests((current) => {
      if (current.includes(interestId)) {
        return current.filter((item) => item !== interestId);
      }
      if (current.length >= MAX_INTERESTS) return current;
      return [...current, interestId];
    });
  };

  // 메모와 관심사 저장
  const savePostCall = async () => {
    const memoContent = memo.trim();
    if (!memoContent || saving) return;
    if (!callRoomId) {
      setSaveError("통화 정보를 확인하지 못했어요. 홈에서 다시 시도해 주세요.");
      return;
    }

    setSaving(true);
    setSaveError(null);
    try {
      try {
        await requestDiaryGeneration(callRoomId, memoContent);
      } catch (error) {
        if (
          !(error instanceof DiaryApiError) ||
          error.status !== 409 ||
          error.code !== "DUPLICATE_RESOURCE"
        ) {
          throw error;
        }

        const memoDiaryId =
          diaryId ??
          (await getAllDiaries()).find((item) => item.callRoomId === callRoomId)
            ?.id ??
          null;
        if (!memoDiaryId) throw error;

        await saveDiaryMemo(memoDiaryId, memoContent);
      }

      if (analysisStatus === "SUCCEEDED" && !analysisFinalizedRef.current) {
        const selectedCandidateIds = selectedInterests.filter((interestId) =>
          analysisCandidateIds.includes(interestId),
        );
        analysisFinalizedRef.current = true;
        try {
          await decidePostCallInterestAnalysis(callRoomId, selectedCandidateIds);
        } catch (error) {
          analysisFinalizedRef.current = false;
          throw error;
        }
      } else if (analysisStatus === "FAILED" && !analysisFinalizedRef.current) {
        await dismissPostCallInterestAnalysis(callRoomId);
        analysisFinalizedRef.current = true;
      }

      if (childId && interestsReady) {
        await replaceChildInterests(
          childId,
          Array.from(new Set([...activeInterestIds, ...selectedInterests])),
        );
      }
      setSaved(true);
    } catch (error) {
      if (isCallTooShortError(error)) {
        setCallTooShortOpen(true);
        return;
      }
      setSaveError(
        error instanceof Error
          ? error.message
          : "통화 메모와 관심사를 저장하지 못했어요. 잠시 후 다시 시도해 주세요.",
      );
    } finally {
      setSaving(false);
    }
  };

  // 관심사 분석 화면 종료 확정
  const finalizeInterestAnalysis = async () => {
    if (!callRoomId || analysisFinalizedRef.current) return;
    await dismissPostCallInterestAnalysis(callRoomId);
    analysisFinalizedRef.current = true;
  };

  // 메모 작성 건너뛰기
  const skipPostCall = async () => {
    if (saving) return;
    if (!callRoomId) {
      setSaveError("통화 정보를 확인하지 못했어요. 홈에서 다시 시도해 주세요.");
      return;
    }

    setSaving(true);
    setSaveError(null);
    try {
      let callTooShort = false;
      try {
        await requestDiaryGeneration(callRoomId);
      } catch (error) {
        if (
          error instanceof DiaryApiError &&
          error.status === 409 &&
          error.code === "DUPLICATE_RESOURCE"
        ) {
          // 기존 그림일기 사용
        } else if (isCallTooShortError(error)) {
          callTooShort = true;
        } else {
          throw error;
        }
      }

      await finalizeInterestAnalysis();
      if (callTooShort) {
        setCallTooShortOpen(true);
        return;
      }
      onComplete();
    } catch (error) {
      setSaveError(
        error instanceof Error
          ? error.message
          : "그림일기를 생성하지 못했어요. 잠시 후 다시 시도해 주세요.",
      );
    } finally {
      setSaving(false);
    }
  };

  if (saved) {
    return (
      <section aria-labelledby="memo-saved-title" className="post-call-saved-screen">
        <div className="post-call-saved-content">
          <h1 id="memo-saved-title">그림 일기가 저장되었어요!</h1>
          <img alt="여우와 토끼가 함께 만든 그림일기" src={memoSavedImage} />
          <button onClick={onViewDiary} type="button">그림일기 보러가기</button>
        </div>
      </section>
    );
  }

  return (
    <div className="post-call-overlay">
      <section aria-labelledby="post-call-title" aria-modal="true" className="post-call-dialog" role="dialog">
        <div aria-hidden="true" className="post-call-tape" />
        <div className="post-call-paper">
          <h1 id="post-call-title">{childName}와의 통화는 어땠나요?</h1>
          <label className="post-call-memo-field">
            <span className="sr-only">통화 메모</span>
            <textarea
              aria-describedby="post-call-memo-count"
              aria-label="통화 메모"
              maxLength={MAX_MEMO_LENGTH}
              onChange={(event) => {
                setMemo(event.target.value.slice(0, MAX_MEMO_LENGTH));
                if (saveError) setSaveError(null);
              }}
              value={memo}
            />
            <span aria-live="polite" className="post-call-memo-count" id="post-call-memo-count">
              {memo.length}/{MAX_MEMO_LENGTH}
            </span>
          </label>

          <div className="post-call-interest-panel">
            <div className="post-call-interest-heading">
              <div>
                <span>오늘 발견한 관심사</span>
                <small>아이 프로필에 추가할 항목을 골라주세요.</small>
              </div>
            </div>

            <div className="post-call-interest-row">
              <div className="post-call-interest-chips">
                {displayedInterests.map((interest) => (
                  <button
                    aria-pressed={selectedInterests.includes(interest.id)}
                    className={selectedInterests.includes(interest.id) ? "is-selected" : ""}
                    key={interest.id}
                    onClick={() => toggleSuggestedInterest(interest.id)}
                    type="button"
                  >
                    {interest.name}
                  </button>
                ))}
                {!interestsLoading && displayedInterests.length === 0 && (
                  <span>아직 추천된 관심사가 없어요.</span>
                )}
                <button
                  className="is-add"
                  disabled={!catalogReady || interestOptions.length === 0}
                  onClick={() => setInterestModalOpen(true)}
                  type="button"
                >
                  + 직접 추가
                </button>
              </div>
            </div>
            <p>
              {analysisStatus === "PENDING"
                ? "관심사 분석을 준비하고 있어요. 메모를 먼저 작성해 주세요."
                : analysisStatus === "RUNNING" || analysisStatus === null
                  ? "통화 내용을 분석하고 있어요. 메모를 먼저 작성해 주세요."
                  : analysisStatus === "FAILED"
                    ? "관심사 분석을 완료하지 못했어요. 메모는 저장할 수 있어요."
                    : "선택한 항목은 저장할 때 아이 프로필 관심사에 추가돼요."}
            </p>
            {interestError && <p role="alert">{interestError}</p>}
          </div>

          <div className="post-call-pet" aria-hidden="true">
            <img alt="" src={postCallCharacter} />
          </div>
        </div>

        <div className="post-call-actions">
          <button
            className="is-skip"
            disabled={saving}
            onClick={() => void skipPostCall()}
            type="button"
          >
            건너뛰기
          </button>
          <button
            className="is-save"
            disabled={!memo.trim() || saving || !interestsReady}
            onClick={() => void savePostCall()}
            type="button"
          >
            {saving ? "저장 중..." : "저장"}
          </button>
          {saveError && (
            <p className="post-call-save-error" role="alert">
              {saveError}
            </p>
          )}
        </div>
      </section>

      <InterestPickerModal
        open={interestModalOpen}
        interests={interestOptions}
        initialSelected={selectedInterests}
        onClose={() => setInterestModalOpen(false)}
        onComplete={(interests) => {
          setSelectedInterests(interests);
          setInterestModalOpen(false);
        }}
      />

      <ConfirmModal
        open={callTooShortOpen}
        title="그림일기를 생성하지 않았어요"
        description={CALL_TOO_SHORT_MESSAGE}
        cancelLabel={null}
        confirmLabel="홈으로"
        onCancel={() => undefined}
        onConfirm={onComplete}
      />
    </div>
  );
}
