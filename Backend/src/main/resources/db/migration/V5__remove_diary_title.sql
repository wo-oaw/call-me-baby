-- The diary contract is body-only. Remove the legacy column from existing databases.
--
-- MySQL 8.4 does not support `ALTER TABLE ... DROP COLUMN IF EXISTS`.
-- The migration can nevertheless be retried after a failed deployment, so inspect
-- INFORMATION_SCHEMA and execute a no-op when the column has already been removed.
SET @diary_title_exists = (
    SELECT COUNT(*)
    FROM information_schema.columns
    WHERE table_schema = DATABASE()
      AND table_name = 'diaries'
      AND column_name = 'title'
);

SET @diary_title_migration_sql = IF(
    @diary_title_exists > 0,
    'ALTER TABLE `diaries` DROP COLUMN `title`',
    'SELECT 1'
);

PREPARE diary_title_migration_statement FROM @diary_title_migration_sql;
EXECUTE diary_title_migration_statement;
DEALLOCATE PREPARE diary_title_migration_statement;
