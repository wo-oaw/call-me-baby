package com.callmebaby.parent.entity;

import jakarta.persistence.Column;
import jakarta.persistence.Entity;
import jakarta.persistence.GeneratedValue;
import jakarta.persistence.GenerationType;
import jakarta.persistence.Id;
import jakarta.persistence.Table;
import lombok.AccessLevel;
import lombok.Getter;
import lombok.NoArgsConstructor;

@Getter
@NoArgsConstructor(access = AccessLevel.PROTECTED)
@Entity
@Table(name = "parents")
public class Parent {

    @Id
    @GeneratedValue(strategy = GenerationType.IDENTITY)
    private Integer id;

    @Column(nullable = false, length = 100)
    private String name;

    @Column(name = "account_status", nullable = false)
    private boolean accountStatus = true;

    private Parent(String name) {
        this.name = name;
    }

    public static Parent create(String name) {
        if (name == null || name.isBlank()) {
            throw new IllegalArgumentException("Parent name must not be blank");
        }
        return new Parent(name);
    }

    public void updateProfile(String name) {
        if (name != null) {
            this.name = name;
        }
    }

    public void deactivate() {
        this.accountStatus = false;
    }

}
