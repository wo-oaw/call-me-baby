package com.callmebaby.child.dto;

import java.time.LocalDate;

import com.callmebaby.child.entity.Gender;
import jakarta.validation.constraints.PastOrPresent;
import jakarta.validation.constraints.Size;

public record ChildPatchRequest(
        @Size(max = 100)
        String name,
        @PastOrPresent
        LocalDate birthDate,
        Gender gender,
        @Size(max = 500)
        String profileImageKey
) {

    public boolean isEmpty() {
        return name == null && birthDate == null && gender == null && profileImageKey == null;
    }
}
