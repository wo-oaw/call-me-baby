package com.callmebaby.callroom.repository;

import java.util.List;
import java.util.Optional;

import com.callmebaby.callroom.entity.CallRoom;
import org.springframework.data.jpa.repository.JpaRepository;

public interface CallRoomRepository extends JpaRepository<CallRoom, Integer> {

    List<CallRoom> findAllByChild_IdOrderByIdDesc(Integer childId);

    Optional<CallRoom> findByIdAndChild_Id(Integer callRoomId, Integer childId);

    Optional<CallRoom> findByIdAndChild_Parent_Id(Integer callRoomId, Integer parentId);
}
