-- CreateTable
CREATE TABLE `product_images` (
    `id` CHAR(36) NOT NULL,
    `productId` CHAR(36) NOT NULL,
    `imageUrl` VARCHAR(2048) NOT NULL,
    `imagePublicId` VARCHAR(255) NULL,
    `imageFilename` VARCHAR(255) NULL,
    `sortOrder` INTEGER NOT NULL DEFAULT 0,
    `isPrimary` BOOLEAN NOT NULL DEFAULT false,
    `createdAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),

    INDEX `product_images_productId_sortOrder_idx`(`productId`, `sortOrder`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- AddForeignKey
ALTER TABLE `product_images` ADD CONSTRAINT `product_images_productId_fkey` FOREIGN KEY (`productId`) REFERENCES `products`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- Additive backfill: preserve each existing product's primary image inside product_images.
INSERT INTO `product_images` (`id`, `productId`, `imageUrl`, `imagePublicId`, `imageFilename`, `sortOrder`, `isPrimary`, `createdAt`)
SELECT UUID(), p.`id`, p.`imageUrl`, p.`imagePublicId`, p.`imageFilename`, 0, true, p.`createdAt`
FROM `products` p
WHERE p.`imageUrl` IS NOT NULL
  AND TRIM(p.`imageUrl`) <> ''
  AND NOT EXISTS (
    SELECT 1 FROM `product_images` pi WHERE pi.`productId` = p.`id`
  );
