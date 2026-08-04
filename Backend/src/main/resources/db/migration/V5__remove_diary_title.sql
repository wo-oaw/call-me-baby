-- The diary contract is body-only. Remove the legacy column from existing databases.
ALTER TABLE `diaries` DROP COLUMN IF EXISTS `title`;
