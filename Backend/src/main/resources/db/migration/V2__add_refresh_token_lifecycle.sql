ALTER TABLE `refresh_tokens`
    ADD COLUMN `token_family` VARCHAR(36) NOT NULL DEFAULT 'legacy'
        COMMENT 'Refresh Token rotation and reuse detection family' AFTER `expires_at`,
    ADD COLUMN `revoked_at` TIMESTAMP NULL
        COMMENT 'Refresh Token revocation time in UTC' AFTER `token_family`,
    ADD COLUMN `replaced_by_token_hash` VARCHAR(255) NULL
        COMMENT 'Hash of the next token created by rotation' AFTER `revoked_at`,
    ADD KEY `IX_refresh_tokens_token_family` (`token_family`);
