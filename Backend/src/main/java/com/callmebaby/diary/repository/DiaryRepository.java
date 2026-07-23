package com.callmebaby.diary.repository;

import java.util.Optional;

import com.callmebaby.diary.entity.Diary;
import org.springframework.data.jpa.repository.JpaRepository;

public interface DiaryRepository extends JpaRepository<Diary, Integer> {

    Optional<Diary> findByCallRoom_Id(Integer callRoomId);
}
