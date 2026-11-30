-- Google sign-in: link a users row to a Google account.
ALTER TABLE `users`
  ADD COLUMN `google_id` VARCHAR(255) NULL DEFAULT NULL AFTER `email`,
  ADD UNIQUE KEY `google_id` (`google_id`);
