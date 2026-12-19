-- E4-F4-T3 (#289): Public PickupPoint catalog, ItemPickupPoint join table,
-- and immutable public pickup point snapshot columns on Booking.
-- Additive migration: existing bookings keep NULL pickup point columns.

CREATE TYPE "PickupPointStatus" AS ENUM ('ACTIVE', 'INACTIVE');

CREATE TABLE "PickupPoint" (
    "id" SERIAL NOT NULL,
    "name" TEXT NOT NULL,
    "publicAddress" TEXT NOT NULL,
    "district" TEXT NOT NULL,
    "city" TEXT NOT NULL,
    "note" TEXT,
    "status" "PickupPointStatus" NOT NULL DEFAULT 'ACTIVE',
    "createdById" INTEGER NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "PickupPoint_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "PickupPoint_name_check" CHECK (length(btrim("name")) >= 3 AND char_length("name") <= 120),
    CONSTRAINT "PickupPoint_publicAddress_check" CHECK (length(btrim("publicAddress")) >= 3 AND char_length("publicAddress") <= 255),
    CONSTRAINT "PickupPoint_district_check" CHECK (length(btrim("district")) > 0 AND char_length("district") <= 100),
    CONSTRAINT "PickupPoint_city_check" CHECK (length(btrim("city")) > 0 AND char_length("city") <= 100),
    CONSTRAINT "PickupPoint_note_check" CHECK ("note" IS NULL OR (length(btrim("note")) > 0 AND char_length("note") <= 500))
);

CREATE INDEX "PickupPoint_status_idx" ON "PickupPoint"("status");

ALTER TABLE "PickupPoint"
    ADD CONSTRAINT "PickupPoint_createdById_fkey"
    FOREIGN KEY ("createdById") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

CREATE TABLE "ItemPickupPoint" (
    "itemId" INTEGER NOT NULL,
    "pickupPointId" INTEGER NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "ItemPickupPoint_pkey" PRIMARY KEY ("itemId", "pickupPointId")
);

CREATE INDEX "ItemPickupPoint_pickupPointId_idx" ON "ItemPickupPoint"("pickupPointId");

ALTER TABLE "ItemPickupPoint"
    ADD CONSTRAINT "ItemPickupPoint_itemId_fkey"
    FOREIGN KEY ("itemId") REFERENCES "Item"("id") ON DELETE CASCADE ON UPDATE CASCADE;

ALTER TABLE "ItemPickupPoint"
    ADD CONSTRAINT "ItemPickupPoint_pickupPointId_fkey"
    FOREIGN KEY ("pickupPointId") REFERENCES "PickupPoint"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

ALTER TABLE "Booking"
    ADD COLUMN "pickupPointId" INTEGER,
    ADD COLUMN "pickupPointName" TEXT,
    ADD COLUMN "pickupPointAddress" TEXT,
    ADD COLUMN "pickupPointArea" TEXT;

CREATE INDEX "Booking_pickupPointId_idx" ON "Booking"("pickupPointId");

ALTER TABLE "Booking"
    ADD CONSTRAINT "Booking_pickupPointId_fkey"
    FOREIGN KEY ("pickupPointId") REFERENCES "PickupPoint"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

ALTER TABLE "Booking"
    ADD CONSTRAINT "Booking_pickup_point_snapshot_check"
    CHECK (
        ("pickupPointId" IS NULL) = ("pickupPointName" IS NULL)
        AND ("pickupPointName" IS NULL) = ("pickupPointAddress" IS NULL)
        AND ("pickupPointName" IS NULL) = ("pickupPointArea" IS NULL)
        AND ("pickupPointName" IS NULL OR length(btrim("pickupPointName")) > 0)
        AND ("pickupPointAddress" IS NULL OR length(btrim("pickupPointAddress")) > 0)
        AND ("pickupPointArea" IS NULL OR length(btrim("pickupPointArea")) > 0)
    );

CREATE OR REPLACE FUNCTION check_booking_links() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF TG_OP = 'INSERT' THEN
    IF NEW.status = 'RETURNED' THEN
      NEW."returnedAt" := timezone('UTC', clock_timestamp());
    ELSIF NEW."returnedAt" IS NOT NULL THEN
      RAISE EXCEPTION 'Return time can only be set on return' USING ERRCODE = '23514';
    END IF;
    RETURN NEW;
  END IF;

  IF NEW."itemId" IS DISTINCT FROM OLD."itemId"
     OR NEW."startDate" IS DISTINCT FROM OLD."startDate"
     OR NEW."endDate" IS DISTINCT FROM OLD."endDate" THEN
    IF EXISTS (SELECT 1 FROM "CalendarDay" WHERE "bookingId" = OLD.id
      AND ("itemId" <> NEW."itemId" OR date NOT BETWEEN NEW."startDate" AND NEW."endDate")) THEN
      RAISE EXCEPTION 'Booking update would invalidate calendar days' USING ERRCODE = '23514';
    END IF;
  END IF;
  IF NEW."totalVnd" IS DISTINCT FROM OLD."totalVnd"
     OR NEW."depositVnd" IS DISTINCT FROM OLD."depositVnd"
     OR NEW."voucherDiscountVnd" IS DISTINCT FROM OLD."voucherDiscountVnd"
     OR NEW."appliedVoucherId" IS DISTINCT FROM OLD."appliedVoucherId" THEN
    RAISE EXCEPTION 'Booking money snapshots are immutable' USING ERRCODE = '23514';
  END IF;
  IF NEW."pickupPointId" IS DISTINCT FROM OLD."pickupPointId"
     OR NEW."pickupPointName" IS DISTINCT FROM OLD."pickupPointName"
     OR NEW."pickupPointAddress" IS DISTINCT FROM OLD."pickupPointAddress"
     OR NEW."pickupPointArea" IS DISTINCT FROM OLD."pickupPointArea" THEN
    RAISE EXCEPTION 'Booking pickup point snapshot is immutable' USING ERRCODE = '23514';
  END IF;
  IF NEW."returnedAt" IS DISTINCT FROM OLD."returnedAt" THEN
    RAISE EXCEPTION 'Return time is managed by the database and immutable' USING ERRCODE = '23514';
  END IF;
  IF OLD."returnedAt" IS NULL AND NEW.status = 'RETURNED' AND OLD.status <> 'RETURNED' THEN
    NEW."returnedAt" := timezone('UTC', clock_timestamp());
  END IF;
  RETURN NEW;
END;
$$;
