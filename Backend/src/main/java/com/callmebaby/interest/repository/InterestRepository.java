package com.callmebaby.interest.repository;

import java.util.List;

import com.callmebaby.interest.entity.Interest;
import org.springframework.data.jpa.repository.JpaRepository;

public interface InterestRepository extends JpaRepository<Interest, Integer> {

    List<Interest> findAllByDefaultInterestAndActive(boolean defaultInterest, boolean active);
}
