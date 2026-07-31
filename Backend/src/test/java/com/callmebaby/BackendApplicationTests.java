package com.callmebaby;

import java.time.Instant;
import java.time.LocalDate;

import com.callmebaby.auth.entity.RefreshToken;
import com.callmebaby.auth.repository.RefreshTokenRepository;
import com.callmebaby.callroom.entity.CallRoom;
import com.callmebaby.callroom.repository.CallRoomRepository;
import com.callmebaby.child.entity.Child;
import com.callmebaby.child.repository.ChildRepository;
import com.callmebaby.diary.entity.Diary;
import com.callmebaby.diary.repository.DiaryRepository;
import com.callmebaby.interest.entity.ChildInterest;
import com.callmebaby.interest.entity.ChildInterestId;
import com.callmebaby.interest.entity.ChildInterestSource;
import com.callmebaby.interest.entity.ChildInterestStatus;
import com.callmebaby.interest.entity.Interest;
import com.callmebaby.interest.repository.ChildInterestRepository;
import com.callmebaby.interest.repository.InterestRepository;
import com.callmebaby.parent.entity.Parent;
import com.callmebaby.parent.repository.ParentRepository;
import com.callmebaby.social.entity.OAuthProvider;
import com.callmebaby.social.entity.SocialAccount;
import com.callmebaby.social.repository.SocialAccountRepository;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.webmvc.test.autoconfigure.AutoConfigureMockMvc;
import org.springframework.data.domain.PageRequest;
import org.springframework.test.context.ActiveProfiles;
import org.springframework.test.web.servlet.MockMvc;

import static org.hamcrest.Matchers.nullValue;
import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertNotNull;
import static org.junit.jupiter.api.Assertions.assertTrue;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.content;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

@SpringBootTest
@AutoConfigureMockMvc
@ActiveProfiles("dev")
class BackendApplicationTests {

    @Autowired
    private MockMvc mockMvc;

    @Autowired
    private ParentRepository parentRepository;

    @Autowired
    private RefreshTokenRepository refreshTokenRepository;

    @Autowired
    private SocialAccountRepository socialAccountRepository;

    @Autowired
    private ChildRepository childRepository;

    @Autowired
    private InterestRepository interestRepository;

    @Autowired
    private ChildInterestRepository childInterestRepository;

    @Autowired
    private CallRoomRepository callRoomRepository;

    @Autowired
    private DiaryRepository diaryRepository;

    @Test
    void contextLoads() {
    }

    @Test
    void unauthenticatedApiReturnsCommonErrorResponse() throws Exception {
        mockMvc.perform(get("/api/parents/me"))
                .andExpect(status().isUnauthorized())
                .andExpect(content().contentTypeCompatibleWith("application/json"))
                .andExpect(jsonPath("$.success").value(false))
                .andExpect(jsonPath("$.data").value(nullValue()))
                .andExpect(jsonPath("$.error.code").value("UNAUTHORIZED"));
    }

    @Test
    void healthEndpointIsPublic() throws Exception {
        mockMvc.perform(get("/actuator/health"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.status").value("UP"));
    }

    @Test
    void jpaMappingsPersistDomainRelationships() {
        Parent parent = parentRepository.save(Parent.create("Test Parent"));
        RefreshToken refreshToken = refreshTokenRepository.save(
                RefreshToken.create(parent, "refresh-token-hash", Instant.parse("2026-08-01T00:00:00Z"))
        );
        socialAccountRepository.save(
                SocialAccount.create(parent, OAuthProvider.GOOGLE, "google-user-01")
        );
        Child child = childRepository.save(Child.create(
                parent,
                "Test Child",
                LocalDate.of(2020, 1, 1),
                null,
                "profile-01"
        ));
        Interest interest = interestRepository.save(Interest.create("Drawing", "Art", true));

        ChildInterest childInterest = childInterestRepository.save(ChildInterest.create(
                child,
                interest,
                ChildInterestSource.DEFAULT,
                ChildInterestStatus.ACTIVE
        ));
        CallRoom callRoom = callRoomRepository.save(CallRoom.create(child));
        Diary diary = diaryRepository.save(Diary.create(callRoom, LocalDate.of(2026, 7, 23)));
        diary.complete("A generated diary body");
        diary.saveMemo("A parent memo");
        diaryRepository.saveAndFlush(diary);

        Parent otherParent = parentRepository.save(Parent.create("Other Parent"));
        Child otherChild = childRepository.save(Child.create(
                otherParent,
                "Other Child",
                LocalDate.of(2021, 2, 2),
                null,
                null
        ));
        CallRoom otherCallRoom = callRoomRepository.save(CallRoom.create(otherChild));
        Diary otherDiary = diaryRepository.save(Diary.create(otherCallRoom, LocalDate.of(2026, 7, 24)));

        assertNotNull(parent.getId());
        assertEquals(parent.getId(), refreshTokenRepository.findByTokenHash("refresh-token-hash")
                .orElseThrow()
                .getParent()
                .getId());
        assertEquals(Instant.parse("2026-08-01T00:00:00Z"), refreshToken.getExpiresAt());
        assertEquals(parent.getId(), socialAccountRepository
                .findByProviderAndProviderUserId(OAuthProvider.GOOGLE, "google-user-01")
                .orElseThrow()
                .getParent()
                .getId());
        assertEquals(parent.getId(), childRepository.findById(child.getId()).orElseThrow().getParent().getId());
        assertEquals(interest.getId(), childInterestRepository.findById(
                new ChildInterestId(child.getId(), interest.getId())
        ).orElseThrow().getInterest().getId());
        assertEquals(callRoom.getId(), diaryRepository.findByCallRoom_Id(callRoom.getId()).orElseThrow().getCallRoom().getId());
        assertTrue(diaryRepository.existsByCallRoom_Id(callRoom.getId()));
        assertEquals(diary.getId(), diaryRepository
                .findByCallRoom_IdAndCallRoom_Child_Parent_Id(callRoom.getId(), parent.getId())
                .orElseThrow()
                .getId());
        assertFalse(diaryRepository
                .findByCallRoom_IdAndCallRoom_Child_Parent_Id(callRoom.getId(), otherParent.getId())
                .isPresent());
        assertEquals(1, diaryRepository
                .findAllByCallRoom_Child_IdAndCallRoom_Child_Parent_IdOrderByDiaryDateDescIdDesc(
                        child.getId(),
                        parent.getId(),
                        PageRequest.of(0, 20)
                )
                .getTotalElements());
        assertEquals(otherDiary.getId(), diaryRepository
                .findByIdAndCallRoom_Child_Parent_Id(otherDiary.getId(), otherParent.getId())
                .orElseThrow()
                .getId());
        assertFalse(diaryRepository
                .findByIdAndCallRoom_Child_Parent_Id(otherDiary.getId(), parent.getId())
                .isPresent());
        assertEquals(
                "A generated diary body",
                diaryRepository.findById(diary.getId()).orElseThrow().getBody()
        );
        assertTrue(diaryRepository.findById(diary.getId()).orElseThrow().hasMemo());
        diary.deleteMemo();
        diaryRepository.saveAndFlush(diary);
        assertFalse(diaryRepository.findById(diary.getId()).orElseThrow().hasMemo());
        assertEquals(diary.getId(), diaryRepository.findById(diary.getId()).orElseThrow().getId());
    }
}
