package com.callmebaby.child.dto;

import static com.callmebaby.child.entity.Child.NAME_MAX_LENGTH;

import java.time.LocalDate;

import com.callmebaby.child.entity.Gender;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.PastOrPresent;
import jakarta.validation.constraints.Size;

public record ChildCreateRequest(
        @NotBlank
        @Size(max = NAME_MAX_LENGTH)
        String name,
        @NotNull
        @PastOrPresent
        LocalDate birthDate,
        Gender gender,
        @Size(max = 500)
        String profileImageKey
) {
}
