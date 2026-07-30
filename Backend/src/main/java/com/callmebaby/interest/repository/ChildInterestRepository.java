package com.callmebaby.interest.repository;

import java.util.List;

import com.callmebaby.interest.entity.ChildInterest;
import com.callmebaby.interest.entity.ChildInterestId;
import com.callmebaby.interest.entity.ChildInterestSource;
import com.callmebaby.interest.entity.ChildInterestStatus;
import org.springframework.data.jpa.repository.EntityGraph;
import org.springframework.data.jpa.repository.JpaRepository;

public interface ChildInterestRepository extends JpaRepository<ChildInterest, ChildInterestId> {

    List<ChildInterest> findAllByChild_IdOrderByInterest_IdAsc(Integer childId);

    List<ChildInterest> findAllByChild_IdAndSourceOrderByInterest_IdAsc(
            Integer childId,
            ChildInterestSource source
    );

    @EntityGraph(attributePaths = "interest")
    List<ChildInterest> findAllByChild_IdAndStatusAndInterest_ActiveTrueOrderByInterest_IdAsc(
            Integer childId,
            ChildInterestStatus status
    );
}
