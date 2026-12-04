-- Two new payment cycles: every week and every 2 weeks, on the weekday of the first due date.
ALTER TABLE `cash_loans` MODIFY `frequency` ENUM('MONTHLY', 'TWICE_MONTHLY', 'WEEKLY', 'FORTNIGHTLY', 'CUSTOM') NOT NULL;
