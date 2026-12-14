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
  IF NEW."returnedAt" IS DISTINCT FROM OLD."returnedAt" THEN
    RAISE EXCEPTION 'Return time is managed by the database and immutable' USING ERRCODE = '23514';
  END IF;
  IF OLD."returnedAt" IS NULL AND NEW.status = 'RETURNED' AND OLD.status <> 'RETURNED' THEN
    NEW."returnedAt" := timezone('UTC', clock_timestamp());
  END IF;
  RETURN NEW;
END;
$$;
