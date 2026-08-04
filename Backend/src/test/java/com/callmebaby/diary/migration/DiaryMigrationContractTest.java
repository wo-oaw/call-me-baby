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

    @Test
    void v5UsesMySqlCompatibleDropColumnSyntax() throws Exception {
        String migration = Files.readString(MIGRATION_PATH, StandardCharsets.UTF_8);

        assertThat(migration).contains("ALTER TABLE `diaries` DROP COLUMN `title`;");
        assertThat(migration).doesNotContain("IF EXISTS");
    }
}
