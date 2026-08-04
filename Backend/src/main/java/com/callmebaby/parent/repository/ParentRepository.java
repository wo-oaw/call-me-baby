package com.callmebaby.parent.repository;

import com.callmebaby.parent.entity.Parent;
import org.springframework.data.jpa.repository.JpaRepository;

public interface ParentRepository extends JpaRepository<Parent, Integer> {
}
