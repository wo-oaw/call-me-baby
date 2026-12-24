package com.callmebaby.parent.repository;

import com.callmebaby.parent.entity.Parent;
import jakarta.persistence.LockModeType;
import org.springframework.data.jpa.repository.Lock;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;

import java.util.Optional;

public interface ParentRepository extends JpaRepository<Parent, Integer> {

    @Lock(LockModeType.PESSIMISTIC_WRITE)
    @Query("select parent from Parent parent where parent.id = :parentId")
    Optional<Parent> findByIdForUpdate(@Param("parentId") Integer parentId);
}
