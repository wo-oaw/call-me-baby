package com.callmebaby.diary.migration;

import static org.assertj.core.api.Assertions.assertThat;

import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.nio.file.Path;

import org.junit.jupiter.api.Test;

class DiaryMigrationContractTest {

    private static final Path MIGRATION_PATH = Path.of(
            "src/main/resources/db/migration/V5__remove_diary_title.sql"
    );
    private static final Path FAILURE_CODE_MIGRATION_PATH = Path.of(
            "src/main/resources/db/migration/V7__add_diary_failure_code.sql"
    );

    @Test
    void v5IsRetryableWhenTitleColumnWasAlreadyRemoved() throws Exception {
        String migration = Files.readString(MIGRATION_PATH, StandardCharsets.UTF_8);

        assertThat(migration)
                .contains("information_schema.columns")
                .contains("table_schema = DATABASE()")
                .contains("column_name = 'title'")
                .contains("ALTER TABLE `diaries` DROP COLUMN `title`")
                .contains("'SELECT 1'")
                .contains("PREPARE diary_title_migration_statement")
                .contains("EXECUTE diary_title_migration_statement")
                .contains("DEALLOCATE PREPARE diary_title_migration_statement");
    }

    @Test
    void v7AddsNullableDiaryFailureCode() throws Exception {
        String migration = Files.readString(FAILURE_CODE_MIGRATION_PATH, StandardCharsets.UTF_8);

        assertThat(migration)
                .contains("ADD COLUMN `failure_code` VARCHAR(32) NULL")
                .contains("AFTER `diary_status`");
    }
}
