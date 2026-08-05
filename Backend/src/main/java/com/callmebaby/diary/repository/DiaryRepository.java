package com.callmebaby.diary.repository;

import java.util.Optional;
import java.time.LocalDate;

import com.callmebaby.diary.entity.Diary;
import jakarta.persistence.LockModeType;
import org.springframework.data.domain.Page;
import org.springframework.data.domain.Pageable;
import org.springframework.data.jpa.repository.Lock;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;

public interface DiaryRepository extends JpaRepository<Diary, Integer> {

    // 통화방 ID로 연결된 그림일기 조회
    Optional<Diary> findByCallRoom_Id(Integer callRoomId);

    /** 그림 저장·생성 요청이 동시에 들어와도 통화방당 그림일기 하나만 만들도록 잠근다. */
    @Lock(LockModeType.PESSIMISTIC_WRITE)
    @Query("""
            select diary
            from Diary diary
            join fetch diary.callRoom callRoom
            where callRoom.id = :callRoomId
            """)
    Optional<Diary> findByCallRoom_IdForUpdate(@Param("callRoomId") Integer callRoomId);

    // 통화방 하나당 그림일기 하나만 생성되도록 중복 생성 여부를 확인
    boolean existsByCallRoom_Id(Integer callRoomId);

    // 특정 아이에 대한 그림일기 목록을 최신순으로 조회
    Page<Diary> findAllByCallRoom_Child_IdAndCallRoom_Child_Parent_IdOrderByDiaryDateDescIdDesc(
            Integer childId,
            Integer parentId,
            Pageable pageable
    );

    @Query(value = """
            select diary
            from Diary diary
            join fetch diary.callRoom callRoom
            join fetch callRoom.child child
            where child.parent.id = :parentId
              and (:childId is null or child.id = :childId)
              and (:diaryDate is null or diary.diaryDate = :diaryDate)
            order by diary.diaryDate desc, diary.id desc
            """,
            countQuery = """
            select count(diary)
            from Diary diary
            join diary.callRoom callRoom
            join callRoom.child child
            where child.parent.id = :parentId
              and (:childId is null or child.id = :childId)
              and (:diaryDate is null or diary.diaryDate = :diaryDate)
            """)
    Page<Diary> findAllByParentAndOptionalFilters(
            @Param("parentId") Integer parentId,
            @Param("childId") Integer childId,
            @Param("diaryDate") LocalDate diaryDate,
            Pageable pageable
    );

    // 현재 부모가 접근할 수 있는 그림일기인지 확인하며 조회
    Optional<Diary> findByIdAndCallRoom_Child_Parent_Id(Integer diaryId, Integer parentId);

    // 현재 부모가 접근할 수 있는 통화방의 그림일기인지 확인하며 조회
    Optional<Diary> findByCallRoom_IdAndCallRoom_Child_Parent_Id(Integer callRoomId, Integer parentId);
}
