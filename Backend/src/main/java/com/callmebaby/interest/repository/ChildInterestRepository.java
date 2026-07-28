package com.callmebaby.interest.repository;

import java.util.List;

import com.callmebaby.interest.entity.ChildInterest;
import com.callmebaby.interest.entity.ChildInterestId;
import com.callmebaby.interest.entity.ChildInterestSource;
import org.springframework.data.jpa.repository.JpaRepository;

public interface ChildInterestRepository extends JpaRepository<ChildInterest, ChildInterestId> {

    List<ChildInterest> findAllByChild_IdOrderByInterest_IdAsc(Integer childId);

    List<ChildInterest> findAllByChild_IdAndSourceOrderByInterest_IdAsc(
            Integer childId,
            ChildInterestSource source
    );
}
