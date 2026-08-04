package com.callmebaby.diary.controller;

import java.time.LocalDate;

import com.callmebaby.common.exception.BusinessException;
import com.callmebaby.common.exception.ErrorCode;
import com.callmebaby.common.response.ApiResponse;
import com.callmebaby.diary.dto.DiaryGenerationRequest;
import com.callmebaby.diary.dto.DiaryGenerationResponse;
import com.callmebaby.diary.dto.DiaryListResponse;
import com.callmebaby.diary.dto.DiaryResponse;
import com.callmebaby.diary.dto.DiaryStatusResponse;
import com.callmebaby.diary.dto.DiaryUpdateRequest;
import com.callmebaby.diary.dto.MemoRequest;
import com.callmebaby.diary.dto.MemoResponse;
import com.callmebaby.diary.service.DiaryCommandService;
import com.callmebaby.diary.service.DiaryMemoService;
import com.callmebaby.diary.service.DiaryQueryService;
import jakarta.validation.Valid;
import jakarta.validation.constraints.Max;
import jakarta.validation.constraints.Min;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.format.annotation.DateTimeFormat;
import org.springframework.security.core.Authentication;
import org.springframework.validation.annotation.Validated;
import org.springframework.web.bind.annotation.DeleteMapping;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PatchMapping;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.PutMapping;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;
import jakarta.validation.constraints.Positive;

@Validated
@RestController
@RequestMapping("/api")
public class DiaryController {
    private final DiaryQueryService diaryQueryService;
    private final DiaryCommandService diaryCommandService;
    private final DiaryMemoService diaryMemoService;

    public DiaryController(
            DiaryQueryService diaryQueryService,
            DiaryCommandService diaryCommandService,
            DiaryMemoService diaryMemoService
    ) {
        this.diaryQueryService = diaryQueryService;
        this.diaryCommandService = diaryCommandService;
        this.diaryMemoService = diaryMemoService;
    }

    /**
     * 현재 보호자에게 등록된 모든 아이의 그림일기를 조회합니다.
     * 아이와 날짜는 각각 또는 함께 필터링할 수 있습니다.
     */
    @GetMapping("/diaries")
    public ApiResponse<DiaryListResponse> getParentDiaries(
            Authentication authentication,
            @RequestParam(required = false) @Positive Integer childId,
            @RequestParam(required = false) @DateTimeFormat(iso = DateTimeFormat.ISO.DATE)
            LocalDate date,
            @RequestParam(defaultValue = "0") @Min(0) int page,
            @RequestParam(defaultValue = "20") @Min(1) @Max(100) int size
    ) {
        return ApiResponse.success(diaryQueryService.getDiaries(
                currentParentId(authentication),
                childId,
                date,
                page,
                size
        ));
    }

    /**
     * 특정 아이의 그림일기 목록을 조회합니다.
     *
     * @param authentication 현재 인증된 부모 정보
     * @param childId 아이 ID
     * @param page 페이지 번호
     * @param size 페이지 크기
     * @return 해당 아이의 그림일기 목록과 페이지 정보
     */
    @GetMapping("/children/{childId}/diaries")
    public ApiResponse<DiaryListResponse> getDiaries(
            Authentication authentication,
            @PathVariable Integer childId,
            @RequestParam(defaultValue = "0") @Min(0) int page,
            @RequestParam(defaultValue = "20") @Min(1) @Max(100) int size
    ) {
        return ApiResponse.success(diaryQueryService.getDiaries(
                currentParentId(authentication),
                childId,
                page,
                size
        ));
    }

    /**
     * 그림일기 상세 정보를 조회합니다.
     *
     * @param authentication 현재 인증된 부모 정보
     * @param diaryId 그림일기 ID
     * @return 그림일기 상세 정보
     */
    @GetMapping("/diaries/{diaryId}")
    public ApiResponse<DiaryResponse> getDiary(
            Authentication authentication,
            @PathVariable Integer diaryId
    ) {
        return ApiResponse.success(diaryQueryService.getDiary(
                currentParentId(authentication),
                diaryId
        ));
    }

    /**
     * 통화방 기준으로 그림일기 생성을 요청합니다.
     *
     * @param authentication 현재 인증된 부모 정보
     * @param callRoomId 통화방 ID
     * @param request 최초 저장할 부모 메모
     * @return 그림일기 생성 요청 접수 정보
     */
    @PostMapping("/call-rooms/{callRoomId}/diary-generation")
    public ResponseEntity<ApiResponse<DiaryGenerationResponse>> requestDiaryGeneration(
            Authentication authentication,
            @PathVariable Integer callRoomId,
            @Valid @RequestBody(required = false) DiaryGenerationRequest request
    ) {
        String memoContent = request == null ? null : request.memoContent();
        DiaryGenerationResponse response = diaryCommandService.requestDiaryGeneration(
                currentParentId(authentication),
                callRoomId,
                memoContent
        );
        return ResponseEntity.status(HttpStatus.ACCEPTED)
                .body(ApiResponse.success(response));
    }

    /**
     * 실패한 그림일기 생성을 재시도합니다.
     *
     * @param authentication 현재 인증된 부모 정보
     * @param diaryId 그림일기 ID
     * @return 그림일기 재생성 요청 접수 정보
     */
    @PostMapping("/diaries/{diaryId}/retry")
    public ResponseEntity<ApiResponse<DiaryGenerationResponse>> retryDiaryGeneration(
            Authentication authentication,
            @PathVariable Integer diaryId
    ) {
        DiaryGenerationResponse response = diaryCommandService.retryDiaryGeneration(
                currentParentId(authentication),
                diaryId
        );
        return ResponseEntity.status(HttpStatus.ACCEPTED)
                .body(ApiResponse.success(response));
    }

    /**
     * Completed diary generation can be regenerated up to the configured limit while its short-lived Redis source exists.
     */
    @PostMapping("/diaries/{diaryId}/regenerate")
    public ResponseEntity<ApiResponse<DiaryGenerationResponse>> regenerateDiary(
            Authentication authentication,
            @PathVariable Integer diaryId
    ) {
        DiaryGenerationResponse response = diaryCommandService.regenerateDiary(
                currentParentId(authentication),
                diaryId
        );
        return ResponseEntity.status(HttpStatus.ACCEPTED)
                .body(ApiResponse.success(response));
    }

    /**
     * AI가 생성한 그림일기의 제목 또는 본문을 보호자가 직접 수정합니다.
     */
    @PatchMapping("/diaries/{diaryId}")
    public ApiResponse<DiaryResponse> updateDiary(
            Authentication authentication,
            @PathVariable Integer diaryId,
            @Valid @RequestBody DiaryUpdateRequest request
    ) {
        diaryCommandService.updateDiary(
                currentParentId(authentication),
                diaryId,
                request
        );
        return ApiResponse.success(diaryQueryService.getDiary(
                currentParentId(authentication),
                diaryId
        ));
    }

    /**
     * 완성된 그림일기를 확정합니다.
     *
     * @param authentication 현재 인증된 부모 정보
     * @param diaryId 그림일기 ID
     * @return 그림일기 확정 상태 정보
     */
    @PostMapping("/diaries/{diaryId}/confirm")
    public ApiResponse<DiaryStatusResponse> confirmDiary(
            Authentication authentication,
            @PathVariable Integer diaryId
    ) {
        return ApiResponse.success(diaryCommandService.confirmDiary(
                currentParentId(authentication),
                diaryId
        ));
    }

    /**
     * 그림일기를 삭제합니다.
     *
     * @param authentication 현재 인증된 부모 정보
     * @param diaryId 그림일기 ID
     * @return 본문 없는 204 응답
     */
    @DeleteMapping("/diaries/{diaryId}")
    public ResponseEntity<Void> deleteDiary(
            Authentication authentication,
            @PathVariable Integer diaryId
    ) {
        diaryCommandService.deleteDiary(currentParentId(authentication), diaryId);
        return ResponseEntity.noContent().build();
    }

    /**
     * 그림일기에 저장된 부모 메모를 조회합니다.
     *
     * @param authentication 현재 인증된 부모 정보
     * @param diaryId 그림일기 ID
     * @return 그림일기 메모 정보
     */
    @GetMapping("/diaries/{diaryId}/memo")
    public ApiResponse<MemoResponse> getDiaryMemo(
            Authentication authentication,
            @PathVariable Integer diaryId
    ) {
        return ApiResponse.success(diaryMemoService.getMemo(
                currentParentId(authentication),
                diaryId
        ));
    }

    /**
     * 그림일기의 부모 메모를 저장하거나 수정합니다.
     *
     * @param authentication 현재 인증된 부모 정보
     * @param diaryId 그림일기 ID
     * @param request 저장할 메모 내용
     * @return 저장된 그림일기 메모 정보
     */
    @PutMapping("/diaries/{diaryId}/memo")
    public ApiResponse<MemoResponse> saveDiaryMemo(
            Authentication authentication,
            @PathVariable Integer diaryId,
            @Valid @RequestBody MemoRequest request
    ) {
        return ApiResponse.success(diaryMemoService.saveMemo(
                currentParentId(authentication),
                diaryId,
                request.memoContent()
        ));
    }

    /**
     * 그림일기에 저장된 부모 메모를 삭제합니다.
     *
     * @param authentication 현재 인증된 부모 정보
     * @param diaryId 그림일기 ID
     * @return 본문 없는 204 응답
     */
    @DeleteMapping("/diaries/{diaryId}/memo")
    public ResponseEntity<Void> deleteDiaryMemo(
            Authentication authentication,
            @PathVariable Integer diaryId
    ) {
        diaryMemoService.deleteMemo(currentParentId(authentication), diaryId);
        return ResponseEntity.noContent().build();
    }

    /**
     * 인증 principal에 담긴 부모 ID를 정수로 변환합니다.
     *
     * @param authentication 현재 인증 정보
     * @return 현재 부모 ID
     */
    private Integer currentParentId(Authentication authentication) {
        try {
            return Integer.valueOf(authentication.getName());
        } catch (NumberFormatException exception) {
            throw new BusinessException(ErrorCode.UNAUTHORIZED);
        }
    }
}
