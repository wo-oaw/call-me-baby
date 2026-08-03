package com.callmebaby.interest.repository;

import java.util.Optional;

import com.callmebaby.interest.entity.PostCallInterestAnalysis;
import jakarta.persistence.LockModeType;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Lock;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;

/** 통화 후 관심사 분석 저장소 */
public interface PostCallInterestAnalysisRepository extends JpaRepository<PostCallInterestAnalysis, Long> {

    /** 통화방별 분석 조회 */
    Optional<PostCallInterestAnalysis> findByCallRoom_Id(Integer callRoomId);

    /** 부모 소유 분석 조회 */
    Optional<PostCallInterestAnalysis> findByCallRoom_IdAndCallRoom_Child_Parent_Id(
            Integer callRoomId,
            Integer parentId
    );

    /** 통화방별 분석 잠금 조회 */
    @Lock(LockModeType.PESSIMISTIC_WRITE)
    @Query("""
            select analysis
            from PostCallInterestAnalysis analysis
            join fetch analysis.callRoom callRoom
            join fetch callRoom.child child
            where callRoom.id = :callRoomId
            """)
    Optional<PostCallInterestAnalysis> findByCallRoomIdForUpdate(
            @Param("callRoomId") Integer callRoomId
    );

    /** 부모 소유 분석 잠금 조회 */
    @Lock(LockModeType.PESSIMISTIC_WRITE)
    @Query("""
            select analysis
            from PostCallInterestAnalysis analysis
            join fetch analysis.callRoom callRoom
            join fetch callRoom.child child
            where callRoom.id = :callRoomId
              and child.parent.id = :parentId
            """)
    Optional<PostCallInterestAnalysis> findOwnedByCallRoomIdForUpdate(
            @Param("callRoomId") Integer callRoomId,
            @Param("parentId") Integer parentId
    );
}
