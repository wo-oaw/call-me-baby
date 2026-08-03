ALTER TABLE `call_rooms`
    ADD COLUMN `child_joined_at` TIMESTAMP NULL DEFAULT NULL AFTER `ended_at`;
