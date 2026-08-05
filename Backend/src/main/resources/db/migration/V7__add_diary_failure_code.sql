ALTER TABLE `diaries`
    ADD COLUMN `failure_code` VARCHAR(32) NULL
        COMMENT '그림일기 생성 실패 사유 코드' AFTER `diary_status`;
