package com.callmebaby.diary.controller;

import java.time.Instant;
import java.time.LocalDate;

import com.callmebaby.callroom.entity.CallRoom;
import com.callmebaby.callroom.repository.CallRoomRepository;
import com.callmebaby.callroom.service.DrawingStorageService;
import com.callmebaby.child.entity.Child;
import com.callmebaby.child.repository.ChildRepository;
import com.callmebaby.diary.entity.Diary;
import com.callmebaby.diary.entity.DiaryFailureCode;
import com.callmebaby.diary.repository.DiaryRepository;
import com.callmebaby.diary.service.DiaryRegenerationSourceStore;
import com.callmebaby.parent.entity.Parent;
import com.callmebaby.parent.repository.ParentRepository;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.webmvc.test.autoconfigure.AutoConfigureMockMvc;
import org.springframework.test.context.ActiveProfiles;
import org.springframework.test.context.bean.override.mockito.MockitoBean;
import org.springframework.test.web.servlet.MockMvc;

import static org.hamcrest.Matchers.nullValue;
import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertTrue;
import static org.mockito.Mockito.when;
import static org.springframework.http.MediaType.APPLICATION_JSON;
import static org.springframework.security.test.web.servlet.request.SecurityMockMvcRequestPostProcessors.csrf;
import static org.springframework.security.test.web.servlet.request.SecurityMockMvcRequestPostProcessors.jwt;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.delete;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.patch;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.put;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

@SpringBootTest
@AutoConfigureMockMvc
@ActiveProfiles("dev")
class DiaryControllerTest {
    @Autowired
    private MockMvc mockMvc;

    @Autowired
    private ParentRepository parentRepository;

    @Autowired
    private ChildRepository childRepository;

    @Autowired
    private CallRoomRepository callRoomRepository;

    @Autowired
    private DiaryRepository diaryRepository;

    @MockitoBean
    private DrawingStorageService drawingStorageService;

    @MockitoBean
    private DiaryRegenerationSourceStore regenerationSourceStore;

    @Test
    void requestDiaryGenerationCreatesDiaryWithMemo() throws Exception {
        Parent parent = parentRepository.save(Parent.create("Diary Generation Parent"));
        Child child = childRepository.save(Child.create(
                parent,
                "Child",
                LocalDate.of(2020, 1, 1),
                null,
                null
        ));
        CallRoom callRoom = callRoomRepository.save(CallRoom.create(child));
        callRoom.activate(Instant.parse("2026-07-28T04:59:00Z"));
        callRoom.end(Instant.parse("2026-07-28T05:00:00Z"));
        callRoomRepository.saveAndFlush(callRoom);

        mockMvc.perform(post("/api/call-rooms/{callRoomId}/diary-generation", callRoom.getId())
                        .contentType(APPLICATION_JSON)
                        .content("{\"memoContent\":\"통화 후 바로 남긴 메모\"}")
                        .with(jwt().jwt(token -> token.subject(parent.getId().toString())))
                        .with(csrf()))
                .andExpect(status().isAccepted())
                .andExpect(jsonPath("$.success").value(true))
                .andExpect(jsonPath("$.data.callRoomId").value(callRoom.getId()))
                .andExpect(jsonPath("$.data.diaryStatus").value("PENDING"))
                .andExpect(jsonPath("$.data.requestedAt").isNotEmpty());

        Diary diary = diaryRepository.findByCallRoom_Id(callRoom.getId()).orElseThrow();
        assertTrue(diary.hasMemo());
    }

    @Test
    void requestDiaryGenerationRejectsTooLongMemo() throws Exception {
        Parent parent = parentRepository.save(Parent.create("Diary Generation Parent"));
        Child child = childRepository.save(Child.create(
                parent,
                "Child",
                LocalDate.of(2020, 1, 1),
                null,
                null
        ));
        CallRoom callRoom = callRoomRepository.save(CallRoom.create(child));
        callRoom.activate(Instant.parse("2026-07-28T04:59:00Z"));
        callRoom.end(Instant.parse("2026-07-28T05:00:00Z"));
        callRoomRepository.saveAndFlush(callRoom);
        String memoContent = "a".repeat(Diary.MEMO_CONTENT_MAX_LENGTH + 1);

        mockMvc.perform(post("/api/call-rooms/{callRoomId}/diary-generation", callRoom.getId())
                        .contentType(APPLICATION_JSON)
                        .content("{\"memoContent\":\"" + memoContent + "\"}")
                        .with(jwt().jwt(token -> token.subject(parent.getId().toString())))
                        .with(csrf()))
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.success").value(false))
                .andExpect(jsonPath("$.error.code").value("INVALID_REQUEST"));

        assertTrue(diaryRepository.findByCallRoom_Id(callRoom.getId()).isEmpty());
    }

    @Test
    void requestDiaryGenerationRejectsDuplicateCallRoom() throws Exception {
        Parent parent = parentRepository.save(Parent.create("Diary Duplicate Parent"));
        Child child = childRepository.save(Child.create(
                parent,
                "Child",
                LocalDate.of(2020, 1, 1),
                null,
                null
        ));
        CallRoom callRoom = callRoomRepository.save(CallRoom.create(child));
        callRoom.activate(Instant.parse("2026-07-28T04:59:00Z"));
        callRoom.end(Instant.parse("2026-07-28T05:00:00Z"));
        callRoomRepository.saveAndFlush(callRoom);
        Diary diary = Diary.create(callRoom, LocalDate.of(2026, 7, 28));
        diary.complete("Existing body");
        diaryRepository.save(diary);

        mockMvc.perform(post("/api/call-rooms/{callRoomId}/diary-generation", callRoom.getId())
                        .contentType(APPLICATION_JSON)
                        .content("{\"memoContent\":\"중복 메모\"}")
                        .with(jwt().jwt(token -> token.subject(parent.getId().toString())))
                        .with(csrf()))
                .andExpect(status().isConflict())
                .andExpect(jsonPath("$.success").value(false))
                .andExpect(jsonPath("$.error.code").value("DUPLICATE_RESOURCE"));
    }

    @Test
    void requestDiaryGenerationReusesPendingDiaryWithConfirmedDrawing() throws Exception {
        Parent parent = parentRepository.save(Parent.create("Diary Drawing Parent"));
        Child child = childRepository.save(Child.create(
                parent,
                "Child",
                LocalDate.of(2020, 1, 1),
                null,
                null
        ));
        CallRoom callRoom = callRoomRepository.save(CallRoom.create(child));
        callRoom.activate(Instant.parse("2026-07-28T04:59:00Z"));
        callRoom.end(Instant.parse("2026-07-28T05:00:00Z"));
        callRoomRepository.saveAndFlush(callRoom);
        Diary diary = Diary.create(callRoom, LocalDate.of(2026, 7, 28));
        diary.updateDrawingObjectKey("drawings/final/parents/%d/children/%d/call-rooms/%d/%s.png".formatted(
                parent.getId(),
                child.getId(),
                callRoom.getId(),
                "550e8400-e29b-41d4-a716-446655440000"
        ));
        diaryRepository.save(diary);

        mockMvc.perform(post("/api/call-rooms/{callRoomId}/diary-generation", callRoom.getId())
                        .contentType(APPLICATION_JSON)
                        .content("{\"memoContent\":\"memo after drawing\"}")
                        .with(jwt().jwt(token -> token.subject(parent.getId().toString())))
                        .with(csrf()))
                .andExpect(status().isAccepted())
                .andExpect(jsonPath("$.success").value(true))
                .andExpect(jsonPath("$.data.callRoomId").value(callRoom.getId()))
                .andExpect(jsonPath("$.data.diaryStatus").value("PENDING"));

        Diary generatedDiary = diaryRepository.findByCallRoom_Id(callRoom.getId()).orElseThrow();
        assertTrue(generatedDiary.hasMemo());
        assertTrue(generatedDiary.getDrawingObjectKey().contains("550e8400-e29b-41d4-a716-446655440000"));
    }

    @Test
    void requestDiaryGenerationRejectsOtherParentsCallRoom() throws Exception {
        Parent parent = parentRepository.save(Parent.create("Diary Generation Forbidden Parent"));
        Parent otherParent = parentRepository.save(Parent.create("Diary Generation Owner"));
        Child otherChild = childRepository.save(Child.create(
                otherParent,
                "Child",
                LocalDate.of(2021, 1, 1),
                null,
                null
        ));
        CallRoom callRoom = callRoomRepository.save(CallRoom.create(otherChild));
        callRoom.end(Instant.parse("2026-07-28T05:00:00Z"));
        callRoomRepository.saveAndFlush(callRoom);

        mockMvc.perform(post("/api/call-rooms/{callRoomId}/diary-generation", callRoom.getId())
                        .contentType(APPLICATION_JSON)
                        .content("{\"memoContent\":\"권한 없는 생성\"}")
                        .with(jwt().jwt(token -> token.subject(parent.getId().toString())))
                        .with(csrf()))
                .andExpect(status().isNotFound())
                .andExpect(jsonPath("$.success").value(false))
                .andExpect(jsonPath("$.error.code").value("RESOURCE_NOT_FOUND"));
    }

    @Test
    void requestDiaryGenerationRejectsUnfinishedCallRoom() throws Exception {
        Parent parent = parentRepository.save(Parent.create("Diary Unfinished Parent"));
        Child child = childRepository.save(Child.create(
                parent,
                "Child",
                LocalDate.of(2020, 1, 1),
                null,
                null
        ));
        CallRoom callRoom = callRoomRepository.save(CallRoom.create(child));

        mockMvc.perform(post("/api/call-rooms/{callRoomId}/diary-generation", callRoom.getId())
                        .contentType(APPLICATION_JSON)
                        .content("{\"memoContent\":\"아직 끝나지 않은 통화\"}")
                        .with(jwt().jwt(token -> token.subject(parent.getId().toString())))
                        .with(csrf()))
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.success").value(false))
                .andExpect(jsonPath("$.error.code").value("INVALID_STATUS_TRANSITION"));
    }

    @Test
    void requestDiaryGenerationRejectsCallShorterThanOneMinute() throws Exception {
        Parent parent = parentRepository.save(Parent.create("Diary Short Call Parent"));
        Child child = childRepository.save(Child.create(
                parent,
                "Child",
                LocalDate.of(2020, 1, 1),
                null,
                null
        ));
        CallRoom callRoom = callRoomRepository.save(CallRoom.create(child));
        callRoom.activate(Instant.parse("2026-07-28T04:59:01Z"));
        callRoom.end(Instant.parse("2026-07-28T05:00:00Z"));
        callRoomRepository.saveAndFlush(callRoom);

        mockMvc.perform(post("/api/call-rooms/{callRoomId}/diary-generation", callRoom.getId())
                        .contentType(APPLICATION_JSON)
                        .content("{\"memoContent\":\"짧은 통화 메모\"}")
                        .with(jwt().jwt(token -> token.subject(parent.getId().toString())))
                        .with(csrf()))
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.success").value(false))
                .andExpect(jsonPath("$.error.code").value("CALL_TOO_SHORT"));

        assertTrue(diaryRepository.findByCallRoom_Id(callRoom.getId()).isEmpty());
    }

    @Test
    void requestDiaryGenerationAcceptsCallExactlyOneMinuteLong() throws Exception {
        Parent parent = parentRepository.save(Parent.create("Diary One Minute Parent"));
        Child child = childRepository.save(Child.create(
                parent,
                "Child",
                LocalDate.of(2020, 1, 1),
                null,
                null
        ));
        CallRoom callRoom = callRoomRepository.save(CallRoom.create(child));
        callRoom.activate(Instant.parse("2026-07-28T04:59:00Z"));
        callRoom.end(Instant.parse("2026-07-28T05:00:00Z"));
        callRoomRepository.saveAndFlush(callRoom);

        mockMvc.perform(post("/api/call-rooms/{callRoomId}/diary-generation", callRoom.getId())
                        .contentType(APPLICATION_JSON)
                        .content("{\"memoContent\":\"1분 통화 메모\"}")
                        .with(jwt().jwt(token -> token.subject(parent.getId().toString())))
                        .with(csrf()))
                .andExpect(status().isAccepted())
                .andExpect(jsonPath("$.success").value(true))
                .andExpect(jsonPath("$.data.diaryStatus").value("PENDING"));
    }

    @Test
    void retryDiaryGenerationRegeneratesFailedDiary() throws Exception {
        Parent parent = parentRepository.save(Parent.create("Diary Retry Parent"));
        Child child = childRepository.save(Child.create(
                parent,
                "Child",
                LocalDate.of(2020, 1, 1),
                null,
                null
        ));
        Diary diary = saveFailedDiary(child, LocalDate.of(2026, 7, 28));

        mockMvc.perform(post("/api/diaries/{diaryId}/retry", diary.getId())
                        .with(jwt().jwt(token -> token.subject(parent.getId().toString())))
                        .with(csrf()))
                .andExpect(status().isAccepted())
                .andExpect(jsonPath("$.success").value(true))
                .andExpect(jsonPath("$.data.diaryId").value(diary.getId()))
                .andExpect(jsonPath("$.data.diaryStatus").value("PENDING"))
                .andExpect(jsonPath("$.data.requestedAt").isNotEmpty());
    }

    @Test
    void getDiaryExposesGenerationFailureCode() throws Exception {
        Parent parent = parentRepository.save(Parent.create("Diary Failure Parent"));
        Child child = childRepository.save(Child.create(
                parent,
                "Child",
                LocalDate.of(2020, 1, 1),
                null,
                null
        ));
        Diary diary = saveFailedDiary(
                child,
                LocalDate.of(2026, 8, 5),
                DiaryFailureCode.INSUFFICIENT_CHILD_SPEECH
        );

        mockMvc.perform(get("/api/diaries/{diaryId}", diary.getId())
                        .with(jwt().jwt(token -> token.subject(parent.getId().toString()))))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.data.diaryStatus").value("FAILED"))
                .andExpect(jsonPath("$.data.failureCode").value("INSUFFICIENT_CHILD_SPEECH"));
    }

    @Test
    void getDiaryExposesRemainingRegenerationAttempts() throws Exception {
        Parent parent = parentRepository.save(Parent.create("Diary Remaining Attempts Parent"));
        Child child = childRepository.save(Child.create(
                parent,
                "Child",
                LocalDate.of(2020, 1, 1),
                null,
                null
        ));
        Diary diary = saveDiary(child, LocalDate.of(2026, 8, 5), "Regenerated diary body");
        when(regenerationSourceStore.getRemainingAttempts(diary.getId())).thenReturn(1);

        mockMvc.perform(get("/api/diaries/{diaryId}", diary.getId())
                        .with(jwt().jwt(token -> token.subject(parent.getId().toString()))))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.data.remainingRegenerationAttempts").value(1));
    }

    @Test
    void retryDiaryGenerationRejectsNonFailedDiary() throws Exception {
        Parent parent = parentRepository.save(Parent.create("Diary Retry Invalid Parent"));
        Child child = childRepository.save(Child.create(
                parent,
                "Child",
                LocalDate.of(2020, 1, 1),
                null,
                null
        ));
        Diary diary = saveDiary(child, LocalDate.of(2026, 7, 28), "Already Completed Diary");

        mockMvc.perform(post("/api/diaries/{diaryId}/retry", diary.getId())
                        .with(jwt().jwt(token -> token.subject(parent.getId().toString())))
                        .with(csrf()))
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.success").value(false))
                .andExpect(jsonPath("$.error.code").value("INVALID_STATUS_TRANSITION"));
    }

    @Test
    void retryDiaryGenerationRejectsOtherParentsDiary() throws Exception {
        Parent parent = parentRepository.save(Parent.create("Diary Retry Forbidden Parent"));
        Parent otherParent = parentRepository.save(Parent.create("Diary Retry Owner"));
        Child otherChild = childRepository.save(Child.create(
                otherParent,
                "Child",
                LocalDate.of(2021, 1, 1),
                null,
                null
        ));
        Diary diary = saveFailedDiary(otherChild, LocalDate.of(2026, 7, 28));

        mockMvc.perform(post("/api/diaries/{diaryId}/retry", diary.getId())
                        .with(jwt().jwt(token -> token.subject(parent.getId().toString())))
                        .with(csrf()))
                .andExpect(status().isNotFound())
                .andExpect(jsonPath("$.success").value(false))
                .andExpect(jsonPath("$.error.code").value("RESOURCE_NOT_FOUND"));
    }

    @Test
    void regenerateDiaryAcceptsUpToThreeTimesForCompletedDiary() throws Exception {
        Parent parent = parentRepository.save(Parent.create("Diary Regeneration Parent"));
        Child child = childRepository.save(Child.create(
                parent,
                "Child",
                LocalDate.of(2020, 1, 1),
                null,
                null
        ));
        Diary diary = saveDiary(child, LocalDate.of(2026, 7, 28), "First diary body");
        when(regenerationSourceStore.claimWithAttempt(diary.getId()))
                .thenReturn(new DiaryRegenerationSourceStore.RegenerationClaim(
                        DiaryRegenerationSourceStore.ClaimResult.CLAIMED, 1))
                .thenReturn(new DiaryRegenerationSourceStore.RegenerationClaim(
                        DiaryRegenerationSourceStore.ClaimResult.CLAIMED, 2))
                .thenReturn(new DiaryRegenerationSourceStore.RegenerationClaim(
                        DiaryRegenerationSourceStore.ClaimResult.CLAIMED, 3))
                .thenReturn(new DiaryRegenerationSourceStore.RegenerationClaim(
                        DiaryRegenerationSourceStore.ClaimResult.LIMIT_EXCEEDED, 0));

        for (int attempt = 0; attempt < 3; attempt++) {
            mockMvc.perform(post("/api/diaries/{diaryId}/regenerate", diary.getId())
                            .with(jwt().jwt(token -> token.subject(parent.getId().toString())))
                            .with(csrf()))
                    .andExpect(status().isAccepted())
                    .andExpect(jsonPath("$.success").value(true))
                    .andExpect(jsonPath("$.data.diaryStatus").value("PENDING"));
            diary.complete("Regenerated diary body " + attempt);
            diaryRepository.saveAndFlush(diary);
        }

        mockMvc.perform(post("/api/diaries/{diaryId}/regenerate", diary.getId())
                        .with(jwt().jwt(token -> token.subject(parent.getId().toString())))
                        .with(csrf()))
                .andExpect(status().isConflict())
                .andExpect(jsonPath("$.success").value(false))
                .andExpect(jsonPath("$.error.code").value("DIARY_REGENERATION_LIMIT_EXCEEDED"));
    }

    @Test
    void regenerateDiaryReturnsGoneWhenRedisSourceExpired() throws Exception {
        Parent parent = parentRepository.save(Parent.create("Expired Regeneration Parent"));
        Child child = childRepository.save(Child.create(
                parent,
                "Child",
                LocalDate.of(2020, 1, 1),
                null,
                null
        ));
        Diary diary = saveDiary(child, LocalDate.of(2026, 7, 28), "Expired diary body");
        when(regenerationSourceStore.claimWithAttempt(diary.getId()))
                .thenReturn(new DiaryRegenerationSourceStore.RegenerationClaim(
                        DiaryRegenerationSourceStore.ClaimResult.SOURCE_EXPIRED, 0));

        mockMvc.perform(post("/api/diaries/{diaryId}/regenerate", diary.getId())
                        .with(jwt().jwt(token -> token.subject(parent.getId().toString())))
                        .with(csrf()))
                .andExpect(status().isGone())
                .andExpect(jsonPath("$.success").value(false))
                .andExpect(jsonPath("$.error.code").value("DIARY_REGENERATION_EXPIRED"));
    }

    @Test
    void confirmDiaryChangesCompletedDiaryToConfirmed() throws Exception {
        Parent parent = parentRepository.save(Parent.create("Diary Confirm Parent"));
        Child child = childRepository.save(Child.create(
                parent,
                "Child",
                LocalDate.of(2020, 1, 1),
                null,
                null
        ));
        Diary diary = saveDiary(child, LocalDate.of(2026, 7, 28), "Confirm Diary");

        mockMvc.perform(post("/api/diaries/{diaryId}/confirm", diary.getId())
                        .with(jwt().jwt(token -> token.subject(parent.getId().toString())))
                        .with(csrf()))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.success").value(true))
                .andExpect(jsonPath("$.data.diaryId").value(diary.getId()))
                .andExpect(jsonPath("$.data.diaryStatus").value("CONFIRMED"))
                .andExpect(jsonPath("$.data.requestedAt").value(nullValue()))
                .andExpect(jsonPath("$.data.confirmedAt").isNotEmpty());
    }

    @Test
    void confirmDiaryRejectsNonCompletedDiary() throws Exception {
        Parent parent = parentRepository.save(Parent.create("Diary Confirm Invalid Parent"));
        Child child = childRepository.save(Child.create(
                parent,
                "Child",
                LocalDate.of(2020, 1, 1),
                null,
                null
        ));
        Diary diary = saveFailedDiary(child, LocalDate.of(2026, 7, 28));

        mockMvc.perform(post("/api/diaries/{diaryId}/confirm", diary.getId())
                        .with(jwt().jwt(token -> token.subject(parent.getId().toString())))
                        .with(csrf()))
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.success").value(false))
                .andExpect(jsonPath("$.error.code").value("INVALID_STATUS_TRANSITION"));
    }

    @Test
    void confirmDiaryRejectsOtherParentsDiary() throws Exception {
        Parent parent = parentRepository.save(Parent.create("Diary Confirm Forbidden Parent"));
        Parent otherParent = parentRepository.save(Parent.create("Diary Confirm Owner"));
        Child otherChild = childRepository.save(Child.create(
                otherParent,
                "Child",
                LocalDate.of(2021, 1, 1),
                null,
                null
        ));
        Diary diary = saveDiary(otherChild, LocalDate.of(2026, 7, 28), "Other Confirm Diary");

        mockMvc.perform(post("/api/diaries/{diaryId}/confirm", diary.getId())
                        .with(jwt().jwt(token -> token.subject(parent.getId().toString())))
                        .with(csrf()))
                .andExpect(status().isNotFound())
                .andExpect(jsonPath("$.success").value(false))
                .andExpect(jsonPath("$.error.code").value("RESOURCE_NOT_FOUND"));
    }

    @Test
    void getDiariesReturnsOnlyCurrentParentsChildDiaries() throws Exception {
        Parent parent = parentRepository.save(Parent.create("Diary List Parent"));
        Child child = childRepository.save(Child.create(
                parent,
                "Child",
                LocalDate.of(2020, 1, 1),
                null,
                null
        ));
        Diary olderDiary = saveDiary(child, LocalDate.of(2026, 7, 20), "Older Diary");
        Diary newerDiary = saveDiary(child, LocalDate.of(2026, 7, 21), "Newer Diary");
        String drawingObjectKey = "drawings/final/parents/%d/children/%d/call-rooms/%d/%s.png".formatted(
                parent.getId(),
                child.getId(),
                newerDiary.getCallRoom().getId(),
                "550e8400-e29b-41d4-a716-446655440000"
        );
        newerDiary.updateDrawingObjectKey(drawingObjectKey);
        diaryRepository.saveAndFlush(newerDiary);
        when(drawingStorageService.issueDownloadUrl(drawingObjectKey))
                .thenReturn("https://s3.example.com/newer-drawing.png");

        Parent otherParent = parentRepository.save(Parent.create("Other Diary List Parent"));
        Child otherChild = childRepository.save(Child.create(
                otherParent,
                "Child",
                LocalDate.of(2021, 1, 1),
                null,
                null
        ));
        saveDiary(otherChild, LocalDate.of(2026, 7, 22), "Other Parent Diary");

        mockMvc.perform(get("/api/children/{childId}/diaries", child.getId())
                        .param("page", "0")
                        .param("size", "10")
                        .with(jwt().jwt(token -> token.subject(parent.getId().toString()))))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.success").value(true))
                .andExpect(jsonPath("$.data.totalElements").value(2))
                .andExpect(jsonPath("$.data.items[0].id").value(newerDiary.getId()))
                .andExpect(jsonPath("$.data.items[0].body").value("Newer Diary"))
                .andExpect(jsonPath("$.data.items[0].drawingUrl").value("https://s3.example.com/newer-drawing.png"))
                .andExpect(jsonPath("$.data.items[1].drawingUrl").value(nullValue()))
                .andExpect(jsonPath("$.data.items[1].id").value(olderDiary.getId()));
    }

    @Test
    void getDiariesRejectsOtherParentsChild() throws Exception {
        Parent parent = parentRepository.save(Parent.create("Diary Forbidden Parent"));
        Parent otherParent = parentRepository.save(Parent.create("Child"));
        Child otherChild = childRepository.save(Child.create(
                otherParent,
                "OtherKid",
                LocalDate.of(2021, 1, 1),
                null,
                null
        ));

        mockMvc.perform(get("/api/children/{childId}/diaries", otherChild.getId())
                        .with(jwt().jwt(token -> token.subject(parent.getId().toString()))))
                .andExpect(status().isNotFound())
                .andExpect(jsonPath("$.success").value(false))
                .andExpect(jsonPath("$.error.code").value("RESOURCE_NOT_FOUND"));
    }

    @Test
    void getParentDiariesSupportsChildAndDateFiltersWithCallSummary() throws Exception {
        Parent parent = parentRepository.save(Parent.create("Parent Diary Overview"));
        Child firstChild = childRepository.save(Child.create(
                parent,
                "첫째 아이",
                LocalDate.of(2020, 1, 1),
                null,
                "profiles/first.png"
        ));
        Child secondChild = childRepository.save(Child.create(
                parent,
                "둘째 아이",
                LocalDate.of(2021, 1, 1),
                null,
                null
        ));

        Diary olderDiary = saveDiary(firstChild, LocalDate.of(2026, 7, 20), "Older Diary");
        olderDiary.saveMemo("첫째 메모");
        CallRoom olderCallRoom = olderDiary.getCallRoom();
        olderCallRoom.activate(Instant.parse("2026-07-20T01:00:00Z"));
        olderCallRoom.end(Instant.parse("2026-07-20T01:30:00Z"));
        diaryRepository.saveAndFlush(olderDiary);
        callRoomRepository.saveAndFlush(olderCallRoom);

        Diary newerDiary = saveDiary(secondChild, LocalDate.of(2026, 7, 21), "Newer Diary");
        CallRoom newerCallRoom = newerDiary.getCallRoom();
        newerCallRoom.activate(Instant.parse("2026-07-21T02:00:00Z"));
        newerCallRoom.end(Instant.parse("2026-07-21T02:45:00Z"));
        callRoomRepository.saveAndFlush(newerCallRoom);

        mockMvc.perform(get("/api/diaries")
                        .param("page", "0")
                        .param("size", "10")
                        .with(jwt().jwt(token -> token.subject(parent.getId().toString()))))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.success").value(true))
                .andExpect(jsonPath("$.data.totalElements").value(2))
                .andExpect(jsonPath("$.data.items[0].childId").value(secondChild.getId()))
                .andExpect(jsonPath("$.data.items[0].childName").value("둘째 아이"))
                .andExpect(jsonPath("$.data.items[0].diaryDate").value("2026-07-21"))
                .andExpect(jsonPath("$.data.items[0].callStartedAt").value("2026-07-21T02:00:00Z"))
                .andExpect(jsonPath("$.data.items[0].callEndedAt").value("2026-07-21T02:45:00Z"))
                .andExpect(jsonPath("$.data.items[0].callDurationSeconds").value(2700))
                .andExpect(jsonPath("$.data.items[1].childProfileImageKey").value("profiles/first.png"))
                .andExpect(jsonPath("$.data.items[1].hasMemo").value(true));

        mockMvc.perform(get("/api/diaries")
                        .param("childId", firstChild.getId().toString())
                        .param("date", "2026-07-20")
                        .with(jwt().jwt(token -> token.subject(parent.getId().toString()))))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.data.totalElements").value(1))
                .andExpect(jsonPath("$.data.items[0].id").value(olderDiary.getId()))
                .andExpect(jsonPath("$.data.items[0].childName").value("첫째 아이"));

        mockMvc.perform(get("/api/diaries")
                        .param("date", "2026-07-21")
                        .with(jwt().jwt(token -> token.subject(parent.getId().toString()))))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.data.totalElements").value(1))
                .andExpect(jsonPath("$.data.items[0].id").value(newerDiary.getId()));
    }

    @Test
    void getParentDiariesRejectsOtherParentsChildFilter() throws Exception {
        Parent parent = parentRepository.save(Parent.create("Parent Diary Filter Owner"));
        Parent otherParent = parentRepository.save(Parent.create("Other Diary Filter Owner"));
        Child otherChild = childRepository.save(Child.create(
                otherParent,
                "Child",
                LocalDate.of(2021, 1, 1),
                null,
                null
        ));

        mockMvc.perform(get("/api/diaries")
                        .param("childId", otherChild.getId().toString())
                        .with(jwt().jwt(token -> token.subject(parent.getId().toString()))))
                .andExpect(status().isNotFound())
                .andExpect(jsonPath("$.success").value(false))
                .andExpect(jsonPath("$.error.code").value("RESOURCE_NOT_FOUND"));
    }

    @Test
    void getDiaryReturnsCurrentParentsDiaryDetail() throws Exception {
        Parent parent = parentRepository.save(Parent.create("Diary Detail Parent"));
        Child child = childRepository.save(Child.create(
                parent,
                "Child",
                LocalDate.of(2020, 1, 1),
                null,
                null
        ));
        Diary diary = saveDiary(child, LocalDate.of(2026, 7, 21), "Detail Diary");
        diary.saveMemo("상세 화면에서 확인할 부모 메모");
        diary.getCallRoom().activate(Instant.parse("2026-07-21T03:00:00Z"));
        diary.getCallRoom().end(Instant.parse("2026-07-21T03:20:00Z"));
        callRoomRepository.saveAndFlush(diary.getCallRoom());
        diaryRepository.saveAndFlush(diary);
        String drawingObjectKey = "drawings/final/parents/%d/children/%d/call-rooms/%d/%s.png".formatted(
                parent.getId(),
                child.getId(),
                diary.getCallRoom().getId(),
                "550e8400-e29b-41d4-a716-446655440000"
        );
        diary.updateDrawingObjectKey(drawingObjectKey);
        diaryRepository.saveAndFlush(diary);
        when(drawingStorageService.issueDownloadUrl(drawingObjectKey))
                .thenReturn("https://s3.example.com/detail-drawing.png");

        mockMvc.perform(get("/api/diaries/{diaryId}", diary.getId())
                        .with(jwt().jwt(token -> token.subject(parent.getId().toString()))))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.success").value(true))
                .andExpect(jsonPath("$.data.id").value(diary.getId()))
                .andExpect(jsonPath("$.data.callRoomId").value(diary.getCallRoom().getId()))
                .andExpect(jsonPath("$.data.childId").value(child.getId()))
                .andExpect(jsonPath("$.data.childName").value("Child"))
                .andExpect(jsonPath("$.data.body").value("Detail Diary"))
                .andExpect(jsonPath("$.data.drawingUrl").value("https://s3.example.com/detail-drawing.png"))
                .andExpect(jsonPath("$.data.diaryStatus").value("COMPLETED"))
                .andExpect(jsonPath("$.data.callStartedAt").value("2026-07-21T03:00:00Z"))
                .andExpect(jsonPath("$.data.callEndedAt").value("2026-07-21T03:20:00Z"))
                .andExpect(jsonPath("$.data.callDurationSeconds").value(1200))
                .andExpect(jsonPath("$.data.memoContent").value("상세 화면에서 확인할 부모 메모"));
    }

    @Test
    void getDiaryRejectsOtherParentsDiary() throws Exception {
        Parent parent = parentRepository.save(Parent.create("Diary Detail Forbidden Parent"));
        Parent otherParent = parentRepository.save(Parent.create("Diary Detail Owner"));
        Child otherChild = childRepository.save(Child.create(
                otherParent,
                "Child",
                LocalDate.of(2021, 1, 1),
                null,
                null
        ));
        Diary diary = saveDiary(otherChild, LocalDate.of(2026, 7, 21), "Other Detail Diary");

        mockMvc.perform(get("/api/diaries/{diaryId}", diary.getId())
                        .with(jwt().jwt(token -> token.subject(parent.getId().toString()))))
                .andExpect(status().isNotFound())
                .andExpect(jsonPath("$.success").value(false))
                .andExpect(jsonPath("$.error.code").value("RESOURCE_NOT_FOUND"));
    }

    @Test
    void updateDiaryAllowsOwnerToEditBody() throws Exception {
        Parent parent = parentRepository.save(Parent.create("Diary Update Parent"));
        Child child = childRepository.save(Child.create(
                parent,
                "Child",
                LocalDate.of(2020, 1, 1),
                null,
                null
        ));
        Diary diary = saveDiary(child, LocalDate.of(2026, 7, 21), "Generated body");

        mockMvc.perform(patch("/api/diaries/{diaryId}", diary.getId())
                        .contentType(APPLICATION_JSON)
                        .content("{\"body\":\"오늘은 함께 그림을 그렸다.\"}")
                        .with(jwt().jwt(token -> token.subject(parent.getId().toString())))
                        .with(csrf()))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.success").value(true))
                .andExpect(jsonPath("$.data.id").value(diary.getId()))
                .andExpect(jsonPath("$.data.body").value("오늘은 함께 그림을 그렸다."))
                .andExpect(jsonPath("$.data.diaryStatus").value("COMPLETED"));
    }

    @Test
    void updateDiaryAllowsManualEntryAfterInsufficientSpeech() throws Exception {
        Parent parent = parentRepository.save(Parent.create("Diary Manual Parent"));
        Child child = childRepository.save(Child.create(
                parent,
                "Child",
                LocalDate.of(2020, 1, 1),
                null,
                null
        ));
        Diary diary = saveFailedDiary(
                child,
                LocalDate.of(2026, 8, 5),
                DiaryFailureCode.INSUFFICIENT_CHILD_SPEECH
        );

        mockMvc.perform(patch("/api/diaries/{diaryId}", diary.getId())
                        .contentType(APPLICATION_JSON)
                        .content("{\"body\":\"오늘은 사용자가 직접 일기를 작성했다.\"}")
                        .with(jwt().jwt(token -> token.subject(parent.getId().toString())))
                        .with(csrf()))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.data.body").value("오늘은 사용자가 직접 일기를 작성했다."))
                .andExpect(jsonPath("$.data.diaryStatus").value("COMPLETED"))
                .andExpect(jsonPath("$.data.failureCode").value(nullValue()));
    }

    @Test
    void updateDiaryRejectsBodyLongerThanLimit() throws Exception {
        Parent parent = parentRepository.save(Parent.create("Diary Update Parent"));
        Child child = childRepository.save(Child.create(
                parent,
                "Child",
                LocalDate.of(2020, 1, 1),
                null,
                null
        ));
        Diary diary = saveDiary(child, LocalDate.of(2026, 7, 21), "Generated body");
        String body = "a".repeat(Diary.BODY_MAX_LENGTH + 1);

        mockMvc.perform(patch("/api/diaries/{diaryId}", diary.getId())
                        .contentType(APPLICATION_JSON)
                        .content("{\"body\":\"" + body + "\"}")
                        .with(jwt().jwt(token -> token.subject(parent.getId().toString())))
                        .with(csrf()))
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.success").value(false))
                .andExpect(jsonPath("$.error.code").value("INVALID_REQUEST"));
    }

    @Test
    void updateDiaryRejectsOtherParentsDiary() throws Exception {
        Parent owner = parentRepository.save(Parent.create("Diary Update Owner"));
        Parent otherParent = parentRepository.save(Parent.create("Diary Update Other Parent"));
        Child child = childRepository.save(Child.create(
                owner,
                "Child",
                LocalDate.of(2020, 1, 1),
                null,
                null
        ));
        Diary diary = saveDiary(child, LocalDate.of(2026, 7, 21), "Owner body");

        mockMvc.perform(patch("/api/diaries/{diaryId}", diary.getId())
                        .contentType(APPLICATION_JSON)
                        .content("{\"body\":\"침해된 본문\"}")
                        .with(jwt().jwt(token -> token.subject(otherParent.getId().toString())))
                        .with(csrf()))
                .andExpect(status().isNotFound())
                .andExpect(jsonPath("$.error.code").value("RESOURCE_NOT_FOUND"));
    }

    @Test
    void updateDiaryRejectsDiaryThatIsNotCompleted() throws Exception {
        Parent parent = parentRepository.save(Parent.create("Diary Pending Update Parent"));
        Child child = childRepository.save(Child.create(
                parent,
                "Child",
                LocalDate.of(2020, 1, 1),
                null,
                null
        ));
        CallRoom callRoom = callRoomRepository.save(CallRoom.create(child));
        Diary diary = diaryRepository.save(Diary.create(callRoom, LocalDate.of(2026, 7, 21)));

        mockMvc.perform(patch("/api/diaries/{diaryId}", diary.getId())
                        .contentType(APPLICATION_JSON)
                        .content("{\"body\":\"아직 생성 중인 본문\"}")
                        .with(jwt().jwt(token -> token.subject(parent.getId().toString())))
                        .with(csrf()))
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.error.code").value("INVALID_STATUS_TRANSITION"));
    }

    @Test
    void deleteDiaryRemovesCurrentParentsDiary() throws Exception {
        Parent parent = parentRepository.save(Parent.create("Diary Delete Parent"));
        Child child = childRepository.save(Child.create(
                parent,
                "Child",
                LocalDate.of(2020, 1, 1),
                null,
                null
        ));
        Diary diary = saveDiary(child, LocalDate.of(2026, 7, 21), "Delete Diary");

        mockMvc.perform(delete("/api/diaries/{diaryId}", diary.getId())
                        .with(jwt().jwt(token -> token.subject(parent.getId().toString())))
                        .with(csrf()))
                .andExpect(status().isNoContent());

        assertFalse(diaryRepository.findById(diary.getId()).isPresent());
    }

    @Test
    void deleteDiaryRejectsOtherParentsDiary() throws Exception {
        Parent parent = parentRepository.save(Parent.create("Diary Delete Forbidden Parent"));
        Parent otherParent = parentRepository.save(Parent.create("Diary Delete Owner"));
        Child otherChild = childRepository.save(Child.create(
                otherParent,
                "Child",
                LocalDate.of(2021, 1, 1),
                null,
                null
        ));
        Diary diary = saveDiary(otherChild, LocalDate.of(2026, 7, 21), "Other Delete Diary");

        mockMvc.perform(delete("/api/diaries/{diaryId}", diary.getId())
                        .with(jwt().jwt(token -> token.subject(parent.getId().toString())))
                        .with(csrf()))
                .andExpect(status().isNotFound())
                .andExpect(jsonPath("$.success").value(false))
                .andExpect(jsonPath("$.error.code").value("RESOURCE_NOT_FOUND"));

        assertTrue(diaryRepository.findById(diary.getId()).isPresent());
    }

    @Test
    void saveAndGetDiaryMemo() throws Exception {
        Parent parent = parentRepository.save(Parent.create("Diary Memo Parent"));
        Child child = childRepository.save(Child.create(
                parent,
                "Child",
                LocalDate.of(2020, 1, 1),
                null,
                null
        ));
        Diary diary = saveDiary(child, LocalDate.of(2026, 7, 21), "Memo Diary");

        mockMvc.perform(put("/api/diaries/{diaryId}/memo", diary.getId())
                        .contentType(APPLICATION_JSON)
                        .content("{\"memoContent\":\"오늘은 색을 많이 썼다.\"}")
                        .with(jwt().jwt(token -> token.subject(parent.getId().toString())))
                        .with(csrf()))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.success").value(true))
                .andExpect(jsonPath("$.data.diaryId").value(diary.getId()))
                .andExpect(jsonPath("$.data.memoContent").value("오늘은 색을 많이 썼다."));

        mockMvc.perform(get("/api/diaries/{diaryId}/memo", diary.getId())
                        .with(jwt().jwt(token -> token.subject(parent.getId().toString()))))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.success").value(true))
                .andExpect(jsonPath("$.data.diaryId").value(diary.getId()))
                .andExpect(jsonPath("$.data.memoContent").value("오늘은 색을 많이 썼다."));
    }

    @Test
    void deleteDiaryMemoClearsMemo() throws Exception {
        Parent parent = parentRepository.save(Parent.create("Diary Memo Delete Parent"));
        Child child = childRepository.save(Child.create(
                parent,
                "Child",
                LocalDate.of(2020, 1, 1),
                null,
                null
        ));
        Diary diary = saveDiary(child, LocalDate.of(2026, 7, 21), "Memo Delete Diary");
        diary.saveMemo("삭제할 메모");
        diaryRepository.saveAndFlush(diary);

        mockMvc.perform(delete("/api/diaries/{diaryId}/memo", diary.getId())
                        .with(jwt().jwt(token -> token.subject(parent.getId().toString())))
                        .with(csrf()))
                .andExpect(status().isNoContent());

        mockMvc.perform(get("/api/diaries/{diaryId}/memo", diary.getId())
                        .with(jwt().jwt(token -> token.subject(parent.getId().toString()))))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.success").value(true))
                .andExpect(jsonPath("$.data.memoContent").value(nullValue()));
    }

    @Test
    void memoApiRejectsOtherParentsDiary() throws Exception {
        Parent parent = parentRepository.save(Parent.create("Diary Memo Forbidden Parent"));
        Parent otherParent = parentRepository.save(Parent.create("Diary Memo Owner"));
        Child otherChild = childRepository.save(Child.create(
                otherParent,
                "Child",
                LocalDate.of(2021, 1, 1),
                null,
                null
        ));
        Diary diary = saveDiary(otherChild, LocalDate.of(2026, 7, 21), "Other Memo Diary");

        mockMvc.perform(get("/api/diaries/{diaryId}/memo", diary.getId())
                        .with(jwt().jwt(token -> token.subject(parent.getId().toString()))))
                .andExpect(status().isNotFound())
                .andExpect(jsonPath("$.error.code").value("RESOURCE_NOT_FOUND"));

        mockMvc.perform(put("/api/diaries/{diaryId}/memo", diary.getId())
                        .contentType(APPLICATION_JSON)
                        .content("{\"memoContent\":\"권한 없는 메모\"}")
                        .with(jwt().jwt(token -> token.subject(parent.getId().toString())))
                        .with(csrf()))
                .andExpect(status().isNotFound())
                .andExpect(jsonPath("$.error.code").value("RESOURCE_NOT_FOUND"));

        mockMvc.perform(delete("/api/diaries/{diaryId}/memo", diary.getId())
                        .with(jwt().jwt(token -> token.subject(parent.getId().toString())))
                        .with(csrf()))
                .andExpect(status().isNotFound())
                .andExpect(jsonPath("$.error.code").value("RESOURCE_NOT_FOUND"));
    }

    @Test
    void saveDiaryMemoRejectsTooLongContent() throws Exception {
        Parent parent = parentRepository.save(Parent.create("Diary Memo Validation Parent"));
        Child child = childRepository.save(Child.create(
                parent,
                "Child",
                LocalDate.of(2020, 1, 1),
                null,
                null
        ));
        Diary diary = saveDiary(child, LocalDate.of(2026, 7, 21), "Memo Validation Diary");
        String memoContent = "a".repeat(Diary.MEMO_CONTENT_MAX_LENGTH + 1);

        mockMvc.perform(put("/api/diaries/{diaryId}/memo", diary.getId())
                        .contentType(APPLICATION_JSON)
                        .content("{\"memoContent\":\"" + memoContent + "\"}")
                        .with(jwt().jwt(token -> token.subject(parent.getId().toString())))
                        .with(csrf()))
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.error.code").value("INVALID_REQUEST"));
    }

    private Diary saveDiary(Child child, LocalDate diaryDate, String body) {
        CallRoom callRoom = callRoomRepository.save(CallRoom.create(child));
        Diary diary = Diary.create(callRoom, diaryDate);
        diary.complete(body);
        return diaryRepository.save(diary);
    }

    private Diary saveFailedDiary(Child child, LocalDate diaryDate) {
        return saveFailedDiary(child, diaryDate, null);
    }

    private Diary saveFailedDiary(
            Child child,
            LocalDate diaryDate,
            DiaryFailureCode failureCode
    ) {
        CallRoom callRoom = callRoomRepository.save(CallRoom.create(child));
        Diary diary = Diary.create(callRoom, diaryDate);
        diary.startProcessing();
        diary.fail(failureCode);
        return diaryRepository.save(diary);
    }
}
