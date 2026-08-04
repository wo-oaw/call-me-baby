package com.callmebaby.child.dto;

import java.time.LocalDate;

import com.callmebaby.child.entity.Gender;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.PastOrPresent;
import jakarta.validation.constraints.Size;

public record ChildCreateRequest(
        @NotBlank
        @Size(max = 100)
        String name,
        @NotNull
        @PastOrPresent
        LocalDate birthDate,
        Gender gender,
        @Size(max = 500)
        String profileImageKey
) {
}
