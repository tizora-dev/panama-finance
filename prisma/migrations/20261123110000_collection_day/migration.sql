-- The weekday a customer pays on (0 = Sunday ... 6 = Saturday), for the "Collection by day" dashboard.
ALTER TABLE `customers` ADD COLUMN `collectionDay` TINYINT NULL;
