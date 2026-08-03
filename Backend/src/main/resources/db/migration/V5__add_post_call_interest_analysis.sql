-- 통화 후 관심사 분석 작업 테이블 생성
CREATE TABLE `post_call_interest_analyses` (
    `id` BIGINT NOT NULL AUTO_INCREMENT,
    `call_room_id` INT NOT NULL,
    `status` ENUM('PENDING', 'RUNNING', 'SUCCEEDED', 'FAILED') NOT NULL,
    `error_code` VARCHAR(50) NULL,
    `requested_at` TIMESTAMP NOT NULL,
    `started_at` TIMESTAMP NULL,
    `completed_at` TIMESTAMP NULL,
    `dismissed_at` TIMESTAMP NULL,
    `reviewed_at` TIMESTAMP NULL,
    PRIMARY KEY (`id`),
    UNIQUE KEY `UK_post_call_interest_analyses_call_room_id` (`call_room_id`),
    CONSTRAINT `FK_call_rooms_TO_post_call_interest_analyses`
        FOREIGN KEY (`call_room_id`)
        REFERENCES `call_rooms` (`id`)
        ON DELETE CASCADE
);

-- 통화별 관심사 분석 후보 테이블 생성
CREATE TABLE `post_call_interest_analysis_candidates` (
    `id` BIGINT NOT NULL AUTO_INCREMENT,
    `analysis_id` BIGINT NOT NULL,
    `interest_id` INT NOT NULL,
    `confidence` DECIMAL(5, 4) NULL,
    `decision` ENUM('APPROVED', 'REJECTED') NULL,
    PRIMARY KEY (`id`),
    UNIQUE KEY `UK_interest_analysis_candidates_analysis_interest`
        (`analysis_id`, `interest_id`),
    KEY `IX_interest_analysis_candidates_interest_id` (`interest_id`),
    CONSTRAINT `FK_interest_analyses_TO_interest_analysis_candidates`
        FOREIGN KEY (`analysis_id`)
        REFERENCES `post_call_interest_analyses` (`id`)
        ON DELETE CASCADE,
    CONSTRAINT `FK_interests_TO_interest_analysis_candidates`
        FOREIGN KEY (`interest_id`)
        REFERENCES `interests` (`id`)
        ON DELETE RESTRICT
);
