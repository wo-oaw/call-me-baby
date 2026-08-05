package com.callmebaby.diary.entity;

import java.time.LocalDate;
import java.util.Objects;

import com.callmebaby.callroom.entity.CallRoom;
import jakarta.persistence.Column;
import jakarta.persistence.Entity;
import jakarta.persistence.EnumType;
import jakarta.persistence.Enumerated;
import jakarta.persistence.FetchType;
import jakarta.persistence.GeneratedValue;
import jakarta.persistence.GenerationType;
import jakarta.persistence.Id;
import jakarta.persistence.JoinColumn;
import jakarta.persistence.OneToOne;
import jakarta.persistence.Table;
import jakarta.persistence.UniqueConstraint;
import lombok.AccessLevel;
import lombok.Getter;
import lombok.NoArgsConstructor;

@Getter
@NoArgsConstructor(access = AccessLevel.PROTECTED)
@Entity
@Table(name = "diaries", uniqueConstraints = @UniqueConstraint(
        name = "UK_diaries_call_room_id",
        columnNames = "call_room_id"
))
public class Diary {
    public static final int BODY_MAX_LENGTH = 378;
    public static final int MEMO_CONTENT_MAX_LENGTH = 320;

    @Id
    @GeneratedValue(strategy = GenerationType.IDENTITY)
    private Integer id;

    @OneToOne(fetch = FetchType.LAZY, optional = false)
    @JoinColumn(name = "call_room_id", nullable = false)
    private CallRoom callRoom;

    @Column(name = "body", nullable = true, length = BODY_MAX_LENGTH)
    private String body;

    @Column(name = "diary_date", nullable = false)
    private LocalDate diaryDate;

    @Enumerated(EnumType.STRING)
    @Column(name = "diary_status", nullable = false, length = 10)
    private DiaryStatus diaryStatus = DiaryStatus.PENDING;

    @Enumerated(EnumType.STRING)
    @Column(name = "failure_code", nullable = true, length = 32)
    private DiaryFailureCode failureCode;

    @Column(name = "drawing_object_key", nullable = true, length = 500)
    private String drawingObjectKey;

    @Column(name = "memo_content", nullable = true, length = MEMO_CONTENT_MAX_LENGTH)
    private String memoContent;

    private Diary(CallRoom callRoom, LocalDate diaryDate) {
        this.callRoom = Objects.requireNonNull(callRoom, "callRoom must not be null");
        this.diaryDate = Objects.requireNonNull(diaryDate, "diaryDate must not be null");
    }

    public static Diary create(CallRoom callRoom, LocalDate diaryDate) {
        return new Diary(callRoom, diaryDate);
    }

    public void startProcessing() {
        this.diaryStatus = DiaryStatus.PROCESSING;
        this.failureCode = null;
    }

    public void complete(String body) {
        this.body = requireMaxLength(body, BODY_MAX_LENGTH, "Diary body");
        this.diaryStatus = DiaryStatus.COMPLETED;
        this.failureCode = null;
    }

    public void updateBody(String body) {
        this.body = requireMaxLength(body, BODY_MAX_LENGTH, "Diary body");
    }

    public void fail() {
        fail(null);
    }

    public void fail(DiaryFailureCode failureCode) {
        this.diaryStatus = DiaryStatus.FAILED;
        this.failureCode = failureCode;
    }

    public void retry() {
        this.diaryStatus = DiaryStatus.PENDING;
        this.failureCode = null;
    }

    public void confirm() {
        this.diaryStatus = DiaryStatus.CONFIRMED;
    }

    public void updateDrawingObjectKey(String drawingObjectKey) {
        this.drawingObjectKey = drawingObjectKey;
    }

    public void saveMemo(String memoContent) {
        this.memoContent = requireMaxLength(memoContent, MEMO_CONTENT_MAX_LENGTH, "Diary memo content");
    }

    public void deleteMemo() {
        this.memoContent = null;
    }

    public boolean hasMemo() {
        return memoContent != null && !memoContent.isBlank();
    }

    private static String requireMaxLength(String value, int maxLength, String fieldName) {
        if (value != null && value.length() > maxLength) {
            throw new IllegalArgumentException(fieldName + " must be at most " + maxLength + " characters");
        }
        return value;
    }

}
