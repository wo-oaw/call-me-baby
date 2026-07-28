ALTER TABLE `child_interests`
    ADD COLUMN `confidence` DECIMAL(5, 4) NULL
        COMMENT 'AI가 산출한 관심사 신뢰도(0 이상 1 이하)' AFTER `status`;
