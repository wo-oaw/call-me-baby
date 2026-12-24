package com.callmebaby.child.repository;

import java.util.List;
import java.util.Optional;

import com.callmebaby.child.entity.Child;
import org.springframework.data.jpa.repository.JpaRepository;

public interface ChildRepository extends JpaRepository<Child, Integer> {

    List<Child> findAllByParent_IdOrderByIdAsc(Integer parentId);

    long countByParent_Id(Integer parentId);

    Optional<Child> findByIdAndParent_Id(Integer childId, Integer parentId);

    boolean existsByIdAndParent_Id(Integer childId, Integer parentId);
}
