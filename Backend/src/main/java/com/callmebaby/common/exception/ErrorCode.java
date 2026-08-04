package com.callmebaby.common.exception;

import org.springframework.http.HttpStatus;

public enum ErrorCode {
    INVALID_GUEST_SESSION("INVALID_GUEST_SESSION", "Invalid or expired guest session.", HttpStatus.UNAUTHORIZED),
    SOCIAL_LOGIN_FAILED("SOCIAL_LOGIN_FAILED", "소셜 로그인에 실패했습니다.", HttpStatus.BAD_REQUEST),
    INVALID_OAUTH_STATE("INVALID_OAUTH_STATE", "OAuth state가 유효하지 않거나 만료되었습니다.", HttpStatus.BAD_REQUEST),
    INVALID_OAUTH_LOGIN_CODE("INVALID_OAUTH_LOGIN_CODE", "OAuth 로그인 코드가 유효하지 않거나 만료되었습니다.", HttpStatus.BAD_REQUEST),
    TERMS_NOT_AGREED("TERMS_NOT_AGREED", "서비스 약관에 동의해야 회원가입을 완료할 수 있습니다.", HttpStatus.BAD_REQUEST),
    ACCOUNT_INACTIVE("ACCOUNT_INACTIVE", "비활성화된 계정입니다.", HttpStatus.FORBIDDEN),
    INVALID_REFRESH_TOKEN("INVALID_REFRESH_TOKEN", "유효하지 않은 Refresh Token입니다.", HttpStatus.UNAUTHORIZED),
    REFRESH_TOKEN_REUSED("REFRESH_TOKEN_REUSED", "Refresh Token 재사용이 감지되었습니다.", HttpStatus.UNAUTHORIZED),
    INVALID_REQUEST("INVALID_REQUEST", "요청이 올바르지 않습니다.", HttpStatus.BAD_REQUEST),
    UNAUTHORIZED("UNAUTHORIZED", "인증이 필요합니다.", HttpStatus.UNAUTHORIZED),
    FORBIDDEN("FORBIDDEN", "접근 권한이 없습니다.", HttpStatus.FORBIDDEN),
    RESOURCE_NOT_FOUND("RESOURCE_NOT_FOUND", "요청한 리소스를 찾을 수 없습니다.", HttpStatus.NOT_FOUND),
    DUPLICATE_RESOURCE("DUPLICATE_RESOURCE", "이미 존재하는 리소스입니다.", HttpStatus.CONFLICT),
    CHILD_LIMIT_EXCEEDED("CHILD_LIMIT_EXCEEDED", "아이 수 제한을 초과했습니다.", HttpStatus.BAD_REQUEST),
    CHILD_ALREADY_IN_CALL("CHILD_ALREADY_IN_CALL", "아이가 이미 통화 중입니다.", HttpStatus.CONFLICT),
    CANVAS_SNAPSHOT_VERSION_CONFLICT("CANVAS_SNAPSHOT_VERSION_CONFLICT", "Canvas snapshot version is stale.", HttpStatus.CONFLICT),
    INVITE_EXPIRED("INVITE_EXPIRED", "초대 링크가 만료되었습니다.", HttpStatus.GONE),
    INVALID_STATUS_TRANSITION("INVALID_STATUS_TRANSITION", "허용되지 않는 상태 변경입니다.", HttpStatus.BAD_REQUEST),
    INVALID_LIVEKIT_WEBHOOK("INVALID_LIVEKIT_WEBHOOK", "LiveKit webhook verification failed.", HttpStatus.UNAUTHORIZED),
    INVALID_INTERNAL_API_KEY("INVALID_INTERNAL_API_KEY", "내부 API 인증에 실패했습니다.", HttpStatus.UNAUTHORIZED),
    AI_SERVICE_UNAVAILABLE("AI_SERVICE_UNAVAILABLE", "AI 서비스를 일시적으로 사용할 수 없습니다.", HttpStatus.SERVICE_UNAVAILABLE),
    CALL_TOO_SHORT("CALL_TOO_SHORT", "통화 시간이 1분 미만이라 그림일기를 생성할 수 없습니다.", HttpStatus.BAD_REQUEST),
    DIARY_REGENERATION_ALREADY_USED("DIARY_REGENERATION_ALREADY_USED", "그림일기 재생성은 이미 사용되었습니다.", HttpStatus.CONFLICT),
    DIARY_REGENERATION_LIMIT_EXCEEDED("DIARY_REGENERATION_LIMIT_EXCEEDED", "그림일기 재생성 가능 횟수를 초과했습니다.", HttpStatus.CONFLICT),
    DIARY_REGENERATION_EXPIRED("DIARY_REGENERATION_EXPIRED", "그림일기 재생성 가능 시간이 만료되었습니다.", HttpStatus.GONE),
    TOO_MANY_REQUESTS("TOO_MANY_REQUESTS", "요청이 너무 많습니다.", HttpStatus.TOO_MANY_REQUESTS),
    INTERNAL_SERVER_ERROR("INTERNAL_SERVER_ERROR", "서버 내부 오류가 발생했습니다.", HttpStatus.INTERNAL_SERVER_ERROR);

    private final String code;
    private final String message;
    private final HttpStatus status;

    ErrorCode(String code, String message, HttpStatus status) {
        this.code = code;
        this.message = message;
        this.status = status;
    }

    public String code() {
        return code;
    }

    public String message() {
        return message;
    }

    public HttpStatus status() {
        return status;
    }
}
