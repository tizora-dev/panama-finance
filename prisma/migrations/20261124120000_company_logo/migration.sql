-- The company's own logo (a small image kept as a data URL), shown on its receipts.
ALTER TABLE `companies` ADD COLUMN `logoData` MEDIUMTEXT NULL;
