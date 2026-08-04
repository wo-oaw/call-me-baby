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

    @Id
    @GeneratedValue(strategy = GenerationType.IDENTITY)
    private Integer id;

    @OneToOne(fetch = FetchType.LAZY, optional = false)
    @JoinColumn(name = "call_room_id", nullable = false)
    private CallRoom callRoom;

    @Column(name = "title", nullable = true, length = 100)
    private String title;

    @Column(name = "body", nullable = true, columnDefinition = "TEXT")
    private String body;

    @Column(name = "diary_date", nullable = false)
    private LocalDate diaryDate;

    @Enumerated(EnumType.STRING)
    @Column(name = "diary_status", nullable = false, length = 10)
    private DiaryStatus diaryStatus = DiaryStatus.PENDING;

    @Column(name = "drawing_object_key", nullable = true, length = 500)
    private String drawingObjectKey;

    @Column(name = "memo_content", nullable = true, columnDefinition = "TEXT")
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
    }

    public void complete(String body) {
        this.body = body;
        this.diaryStatus = DiaryStatus.COMPLETED;
    }

    public void updateContent(String title, String body) {
        if (title != null) {
            this.title = title;
        }
        if (body != null) {
            this.body = body;
        }
    }

    public void fail() {
        this.diaryStatus = DiaryStatus.FAILED;
    }

    public void retry() {
        this.diaryStatus = DiaryStatus.PENDING;
    }

    public void confirm() {
        this.diaryStatus = DiaryStatus.CONFIRMED;
    }

    public void updateDrawingObjectKey(String drawingObjectKey) {
        this.drawingObjectKey = drawingObjectKey;
    }

    public void saveMemo(String memoContent) {
        this.memoContent = memoContent;
    }

    public void deleteMemo() {
        this.memoContent = null;
    }

    public boolean hasMemo() {
        return memoContent != null && !memoContent.isBlank();
    }

}
