package com.callmebaby.interest.repository;

import java.util.Collection;
import java.util.List;

import com.callmebaby.interest.entity.Interest;
import org.springframework.data.jpa.repository.JpaRepository;

public interface InterestRepository extends JpaRepository<Interest, Integer> {

    List<Interest> findAllByDefaultInterestAndActiveOrderByIdAsc(boolean defaultInterest, boolean active);

    List<Interest> findAllByIdInAndActiveTrue(Collection<Integer> ids);

    List<Interest> findAllByNameInAndActiveTrue(Collection<String> names);
}
