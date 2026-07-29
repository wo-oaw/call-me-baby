package com.callmebaby.child.dto;

import java.time.LocalDate;

import com.callmebaby.child.entity.Child;
import com.callmebaby.child.entity.Gender;

public record ChildResponse(
        Integer id,
        String name,
        LocalDate birthDate,
        Gender gender,
        String profileImageKey
) {

    public static ChildResponse from(Child child) {
        return new ChildResponse(
                child.getId(),
                child.getName(),
                child.getBirthDate(),
                child.getGender(),
                child.getProfileImageKey()
        );
    }
}
