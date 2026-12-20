-- E4-F9-T2 (#312 / US-015): Đánh giá hai chiều sau quyết toán.
-- Bảo toàn 100% bản ghi Review hiện có (không drop bảng hay xóa dữ liệu):
-- 1. Kiểm tra tiền điều kiện dữ liệu cũ (fail-fast).
-- 2. Thêm cột targetId, backfill từ cặp (Booking.renterId, Item.ownerId) và siết NOT NULL + FK + index.
-- 3. Đổi ràng buộc duy nhất từ UNIQUE (bookingId) sang UNIQUE (bookingId, authorId).
-- 4. Thêm CHECK (rating BETWEEN 1 AND 5), CHECK (authorId <> targetId) và trigger bảo vệ toàn vẹn / append-only.

-- Bước 1: Kiểm tra tiền điều kiện dữ liệu Review hiện có (fail-fast, không xóa bản ghi).
DO $$
BEGIN
  IF EXISTS (
    SELECT 1
    FROM "Review"
    WHERE "rating" < 1 OR "rating" > 5
  ) THEN
    RAISE EXCEPTION 'Existing Review rows have rating outside 1..5; review data before migrating'
      USING ERRCODE = '23514';
  END IF;

  IF EXISTS (
    SELECT 1
    FROM "Review" AS r
    LEFT JOIN "Booking" AS b ON b."id" = r."bookingId"
    LEFT JOIN "Item" AS i ON i."id" = b."itemId"
    WHERE b."id" IS NULL
       OR i."id" IS NULL
       OR (r."authorId" <> b."renterId" AND r."authorId" <> i."ownerId")
       OR b."renterId" = i."ownerId"
  ) THEN
    RAISE EXCEPTION 'Existing Review rows have authorId not matching booking participant; review data before migrating'
      USING ERRCODE = '23514';
  END IF;
END $$;

-- Bước 2: Thêm cột targetId tạm thời cho phép NULL để backfill toàn bộ bản ghi cũ.
ALTER TABLE "Review" ADD COLUMN "targetId" INTEGER;

-- Bước 3: Backfill targetId cho 100% bản ghi Review cũ.
UPDATE "Review" AS r
SET "targetId" = CASE
  WHEN r."authorId" = b."renterId" THEN i."ownerId"
  WHEN r."authorId" = i."ownerId" THEN b."renterId"
END
FROM "Booking" AS b
JOIN "Item" AS i ON i."id" = b."itemId"
WHERE r."bookingId" = b."id"
  AND r."targetId" IS NULL;

DO $$
BEGIN
  IF EXISTS (
    SELECT 1
    FROM "Review"
    WHERE "targetId" IS NULL
  ) THEN
    RAISE EXCEPTION 'Backfill failed: some Review rows still have NULL targetId'
      USING ERRCODE = '23514';
  END IF;
END $$;

-- Bước 4: Siết NOT NULL, khóa ngoại ON DELETE RESTRICT và chỉ mục phục vụ tổng hợp hồ sơ.
ALTER TABLE "Review" ALTER COLUMN "targetId" SET NOT NULL;

ALTER TABLE "Review"
  ADD CONSTRAINT "Review_targetId_fkey"
  FOREIGN KEY ("targetId") REFERENCES "User"("id")
  ON DELETE RESTRICT ON UPDATE CASCADE;

CREATE INDEX "Review_targetId_idx" ON "Review"("targetId");

-- Bước 5: Đổi ràng buộc duy nhất từ bookingId đơn lẻ sang cặp (bookingId, authorId).
DROP INDEX "Review_bookingId_key";

CREATE UNIQUE INDEX "Review_bookingId_authorId_key" ON "Review"("bookingId", "authorId");

-- Bước 6: Ràng buộc kiểm tra điểm số nguyên 1..5 và chống tự đánh giá ở tầng cơ sở dữ liệu.
ALTER TABLE "Review"
  ADD CONSTRAINT "Review_rating_range_check"
  CHECK ("rating" BETWEEN 1 AND 5);

ALTER TABLE "Review"
  ADD CONSTRAINT "Review_author_target_diff_check"
  CHECK ("authorId" <> "targetId");

-- Bước 7: Trigger kiểm tra đúng cặp (renterId, ownerId) của booking khi INSERT và giữ Review append-only.
CREATE FUNCTION check_review_integrity() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE
  v_renter_id integer;
  v_owner_id integer;
BEGIN
  IF TG_OP <> 'INSERT' THEN
    RAISE EXCEPTION 'Review is append-only' USING ERRCODE = '23514';
  END IF;

  SELECT b."renterId", i."ownerId"
  INTO v_renter_id, v_owner_id
  FROM "Booking" AS b
  JOIN "Item" AS i ON i."id" = b."itemId"
  WHERE b."id" = NEW."bookingId";

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Booking does not exist' USING ERRCODE = '23503';
  END IF;

  IF NOT (
    (NEW."authorId" = v_renter_id AND NEW."targetId" = v_owner_id)
    OR (NEW."authorId" = v_owner_id AND NEW."targetId" = v_renter_id)
  ) THEN
    RAISE EXCEPTION 'Review author and target must be opposite participants of the booking'
      USING ERRCODE = '23514';
  END IF;

  RETURN NEW;
END;
$$;

CREATE TRIGGER "Review_check_integrity"
BEFORE INSERT OR UPDATE OR DELETE ON "Review"
FOR EACH ROW EXECUTE FUNCTION check_review_integrity();
