package com.callmebaby.auth.dto;

public record CsrfTokenResponse(
        String token,
        String headerName
) {
}
