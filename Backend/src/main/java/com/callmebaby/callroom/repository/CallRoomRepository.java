package com.callmebaby.callroom.repository;

import java.util.List;
import java.util.Optional;
import java.time.Instant;

import com.callmebaby.callroom.entity.CallRoom;
import com.callmebaby.callroom.entity.RoomStatus;
import jakarta.persistence.LockModeType;
import org.springframework.data.jpa.repository.Lock;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;
import org.springframework.data.jpa.repository.JpaRepository;

public interface CallRoomRepository extends JpaRepository<CallRoom, Integer> {

    List<CallRoom> findAllByChild_IdOrderByIdDesc(Integer childId);

    Optional<CallRoom> findByIdAndChild_Id(Integer callRoomId, Integer childId);

    @Lock(LockModeType.PESSIMISTIC_WRITE)
    @Query("""
            select callRoom
            from CallRoom callRoom
            join fetch callRoom.child child
            where callRoom.id = :callRoomId
              and child.id = :childId
            """)
    Optional<CallRoom> findByIdAndChild_IdForUpdate(
            @Param("callRoomId") Integer callRoomId,
            @Param("childId") Integer childId
    );

    @Lock(LockModeType.PESSIMISTIC_WRITE)
    @Query("select callRoom from CallRoom callRoom where callRoom.id = :callRoomId")
    Optional<CallRoom> findByIdForUpdate(@Param("callRoomId") Integer callRoomId);

    Optional<CallRoom> findByIdAndChild_Parent_Id(Integer callRoomId, Integer parentId);

    /** 통화방과 아이 및 부모 소유권 확인 */
    boolean existsByIdAndChild_IdAndChild_Parent_Id(
            Integer callRoomId,
            Integer childId,
            Integer parentId
    );

    @Lock(LockModeType.PESSIMISTIC_WRITE)
    @Query("""
            select callRoom
            from CallRoom callRoom
            join fetch callRoom.child child
            where callRoom.id = :callRoomId
              and child.parent.id = :parentId
            """)
    Optional<CallRoom> findByIdAndChild_Parent_IdForUpdate(
            @Param("callRoomId") Integer callRoomId,
            @Param("parentId") Integer parentId
    );

    @Lock(LockModeType.PESSIMISTIC_WRITE)
    @Query("""
            select callRoom
            from CallRoom callRoom
            where callRoom.child.id = :childId
              and callRoom.id <> :excludedCallRoomId
              and callRoom.roomStatus in :roomStatuses
            order by callRoom.id desc
            """)
    List<CallRoom> findJoinableRoomsForUpdate(
            @Param("childId") Integer childId,
            @Param("excludedCallRoomId") Integer excludedCallRoomId,
            @Param("roomStatuses") List<RoomStatus> roomStatuses
    );

    @Lock(LockModeType.PESSIMISTIC_WRITE)
    @Query("""
            select callRoom
            from CallRoom callRoom
            join fetch callRoom.child child
            where child.id = :childId
              and child.parent.id = :parentId
              and callRoom.roomStatus in :roomStatuses
            order by callRoom.id desc
            """)
    List<CallRoom> findJoinableRoomsForParentAndChildForUpdate(
            @Param("childId") Integer childId,
            @Param("parentId") Integer parentId,
            @Param("roomStatuses") List<RoomStatus> roomStatuses
    );

    @Query("""
            select callRoom.id
            from CallRoom callRoom
            where callRoom.roomStatus = :roomStatus
              and callRoom.startedAt is not null
              and callRoom.startedAt <= :startedBefore
            order by callRoom.id asc
            """)
    List<Integer> findIdsForOrphanReconciliation(
            @Param("roomStatus") RoomStatus roomStatus,
            @Param("startedBefore") Instant startedBefore
    );
}
