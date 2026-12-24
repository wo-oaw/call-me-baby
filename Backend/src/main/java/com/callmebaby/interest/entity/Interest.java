package com.callmebaby.interest.entity;

import jakarta.persistence.Column;
import jakarta.persistence.Entity;
import jakarta.persistence.GeneratedValue;
import jakarta.persistence.GenerationType;
import jakarta.persistence.Id;
import jakarta.persistence.Table;
import jakarta.persistence.UniqueConstraint;
import lombok.AccessLevel;
import lombok.Getter;
import lombok.NoArgsConstructor;

@Getter
@NoArgsConstructor(access = AccessLevel.PROTECTED)
@Entity
@Table(name = "interests", uniqueConstraints = @UniqueConstraint(
        name = "UK_interests_interest_name",
        columnNames = "interest_name"
))
public class Interest {

    @Id
    @GeneratedValue(strategy = GenerationType.IDENTITY)
    private Integer id;

    @Column(name = "interest_name", nullable = false, length = 100)
    private String name;

    @Column(name = "category", nullable = true, length = 100)
    private String category;

    @Column(name = "is_default", nullable = false)
    private boolean defaultInterest;

    @Column(name = "is_active", nullable = false)
    private boolean active = true;

    private Interest(String name, String category, boolean defaultInterest, boolean active) {
        this.name = name;
        this.category = category;
        this.defaultInterest = defaultInterest;
        this.active = active;
    }

    public static Interest create(String name, String category, boolean defaultInterest) {
        return new Interest(name, category, defaultInterest, true);
    }

    public void deactivate() {
        this.active = false;
    }

    public void activate() {
        this.active = true;
    }

}
