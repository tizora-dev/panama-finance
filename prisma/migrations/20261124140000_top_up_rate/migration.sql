-- A top-up can carry its own interest rate: for the new amount only, or for the whole balance from then on.
ALTER TABLE `loan_top_ups` ADD COLUMN `rate` DECIMAL(7, 3) NULL;
ALTER TABLE `loan_top_ups` ADD COLUMN `rateApplies` ENUM('NEW_ONLY', 'WHOLE') NOT NULL DEFAULT 'NEW_ONLY';
