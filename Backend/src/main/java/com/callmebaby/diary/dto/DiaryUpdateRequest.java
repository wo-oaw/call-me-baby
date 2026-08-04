package com.callmebaby.diary.dto;

import jakarta.validation.constraints.Size;

public record DiaryUpdateRequest(
        @Size(max = 100, message = "title must be at most 100 characters")
        String title,
        String body
) {
    public boolean isEmpty() {
        return title == null && body == null;
    }

    public boolean hasBlankValue() {
        return title != null && title.isBlank()
                || body != null && body.isBlank();
    }
}
