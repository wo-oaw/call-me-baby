package com.callmebaby.child.entity;

import java.time.LocalDate;

import com.callmebaby.parent.entity.Parent;
import jakarta.persistence.Column;
import jakarta.persistence.Entity;
import jakarta.persistence.EnumType;
import jakarta.persistence.Enumerated;
import jakarta.persistence.FetchType;
import jakarta.persistence.GeneratedValue;
import jakarta.persistence.GenerationType;
import jakarta.persistence.Id;
import jakarta.persistence.JoinColumn;
import jakarta.persistence.ManyToOne;
import jakarta.persistence.Table;
import lombok.AccessLevel;
import lombok.Getter;
import lombok.NoArgsConstructor;

@Getter
@NoArgsConstructor(access = AccessLevel.PROTECTED)
@Entity
@Table(name = "children")
public class Child {
    public static final int NAME_MAX_LENGTH = 10;

    @Id
    @GeneratedValue(strategy = GenerationType.IDENTITY)
    private Integer id;

    @ManyToOne(fetch = FetchType.LAZY, optional = false)
    @JoinColumn(name = "parent_id", nullable = false)
    private Parent parent;

    @Column(nullable = false, length = NAME_MAX_LENGTH)
    private String name;

    @Column(name = "birth_date", nullable = false)
    private LocalDate birthDate;

    @Enumerated(EnumType.STRING)
    @Column(name = "gender", nullable = true, length = 10)
    private Gender gender;

    @Column(name = "profile_image_key", nullable = true, length = 500)
    private String profileImageKey;

    private Child(Parent parent, String name, LocalDate birthDate, Gender gender, String profileImageKey) {
        this.parent = parent;
        this.name = requireMaxLength(name, NAME_MAX_LENGTH, "Child name");
        this.birthDate = birthDate;
        this.gender = gender;
        this.profileImageKey = profileImageKey;
    }

    public static Child create(
            Parent parent,
            String name,
            LocalDate birthDate,
            Gender gender,
            String profileImageKey
    ) {
        return new Child(parent, name, birthDate, gender, profileImageKey);
    }

    public void update(String name, LocalDate birthDate, Gender gender, String profileImageKey) {
        if (name != null) {
            this.name = requireMaxLength(name, NAME_MAX_LENGTH, "Child name");
        }
        if (birthDate != null) {
            this.birthDate = birthDate;
        }
        if (gender != null) {
            this.gender = gender;
        }
        if (profileImageKey != null) {
            this.profileImageKey = profileImageKey;
        }
    }

    private static String requireMaxLength(String value, int maxLength, String fieldName) {
        if (value != null && value.length() > maxLength) {
            throw new IllegalArgumentException(fieldName + " must be at most " + maxLength + " characters");
        }
        return value;
    }

}
