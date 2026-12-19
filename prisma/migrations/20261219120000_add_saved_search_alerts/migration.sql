-- CreateTable
CREATE TABLE "SavedSearchAlert" (
    "id" SERIAL NOT NULL,
    "renterId" INTEGER NOT NULL,
    "query" TEXT,
    "categoryId" INTEGER,
    "fromDate" DATE NOT NULL,
    "toDate" DATE NOT NULL,
    "consentAcceptedAt" TIMESTAMP(3) NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "SavedSearchAlert_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "SavedSearchAlert_date_range_check" CHECK ("fromDate" <= "toDate")
);

-- CreateTable
CREATE TABLE "SavedSearchAlertDelivery" (
    "id" SERIAL NOT NULL,
    "alertId" INTEGER NOT NULL,
    "itemId" INTEGER NOT NULL,
    "notificationId" INTEGER,
    "deliveredAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "SavedSearchAlertDelivery_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "SavedSearchAlert_renterId_createdAt_idx" ON "SavedSearchAlert"("renterId", "createdAt");

-- CreateIndex
CREATE INDEX "SavedSearchAlert_categoryId_fromDate_toDate_idx" ON "SavedSearchAlert"("categoryId", "fromDate", "toDate");

-- CreateIndex
CREATE INDEX "SavedSearchAlertDelivery_itemId_idx" ON "SavedSearchAlertDelivery"("itemId");

-- CreateIndex
CREATE UNIQUE INDEX "SavedSearchAlertDelivery_alertId_itemId_key" ON "SavedSearchAlertDelivery"("alertId", "itemId");

-- AddForeignKey
ALTER TABLE "SavedSearchAlert" ADD CONSTRAINT "SavedSearchAlert_renterId_fkey" FOREIGN KEY ("renterId") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "SavedSearchAlert" ADD CONSTRAINT "SavedSearchAlert_categoryId_fkey" FOREIGN KEY ("categoryId") REFERENCES "Category"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "SavedSearchAlertDelivery" ADD CONSTRAINT "SavedSearchAlertDelivery_alertId_fkey" FOREIGN KEY ("alertId") REFERENCES "SavedSearchAlert"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "SavedSearchAlertDelivery" ADD CONSTRAINT "SavedSearchAlertDelivery_itemId_fkey" FOREIGN KEY ("itemId") REFERENCES "Item"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "SavedSearchAlertDelivery" ADD CONSTRAINT "SavedSearchAlertDelivery_notificationId_fkey" FOREIGN KEY ("notificationId") REFERENCES "Notification"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- Update Notification_code_valid_check to allow NTF-014 (US-014)
ALTER TABLE "Notification" DROP CONSTRAINT "Notification_code_valid_check";
ALTER TABLE "Notification" ADD CONSTRAINT "Notification_code_valid_check" CHECK (
    "code" IN (
        'NTF-001',
        'NTF-002',
        'NTF-003',
        'NTF-005',
        'NTF-006',
        'NTF-007',
        'NTF-008',
        'NTF-009',
        'NTF-010',
        'NTF-011',
        'NTF-012',
        'NTF-013',
        'NTF-014'
    )
);
