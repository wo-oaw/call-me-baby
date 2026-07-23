package com.callmebaby.interest.entity;

import java.io.Serializable;
import java.util.Objects;

import jakarta.persistence.Embeddable;
import lombok.AccessLevel;
import lombok.Getter;
import lombok.NoArgsConstructor;

@Getter
@NoArgsConstructor(access = AccessLevel.PROTECTED)
@Embeddable
public class ChildInterestId implements Serializable {

    private Integer childId;
    private Integer interestId;

    public ChildInterestId(Integer childId, Integer interestId) {
        this.childId = childId;
        this.interestId = interestId;
    }

    @Override
    public boolean equals(Object object) {
        if (this == object) {
            return true;
        }
        if (!(object instanceof ChildInterestId that)) {
            return false;
        }
        return Objects.equals(childId, that.childId) && Objects.equals(interestId, that.interestId);
    }

    @Override
    public int hashCode() {
        return Objects.hash(childId, interestId);
    }
}
