-- How interest is worked out: FLAT (a fixed amount for the whole term, the way loans worked until now)
-- or REDUCING (a percentage of the principal still unpaid, for every instalment period).
ALTER TABLE `cash_loans` ADD COLUMN `interestMethod` ENUM('FLAT', 'REDUCING') NOT NULL DEFAULT 'FLAT';
