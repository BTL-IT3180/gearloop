-- Add simulated rent-refund policy snapshots and one-time cancellation vouchers.
ALTER TABLE "Booking"
    ADD COLUMN "rentalRefundPolicyVnd" INTEGER NOT NULL DEFAULT 0,
    ADD COLUMN "voucherDiscountVnd" INTEGER NOT NULL DEFAULT 0,
    ADD COLUMN "appliedVoucherId" INTEGER,
    ADD CONSTRAINT "Booking_rental_refund_policy_nonnegative_check"
        CHECK ("rentalRefundPolicyVnd" >= 0 AND "rentalRefundPolicyVnd" <= "totalVnd"),
    ADD CONSTRAINT "Booking_voucher_discount_nonnegative_check"
        CHECK ("voucherDiscountVnd" >= 0 AND "voucherDiscountVnd" <= "totalVnd");

CREATE TABLE "RentalVoucher" (
    "id" SERIAL NOT NULL,
    "code" TEXT NOT NULL,
    "recipientId" INTEGER NOT NULL,
    "sourceBookingId" INTEGER NOT NULL,
    "discountPercent" INTEGER NOT NULL DEFAULT 10,
    "redeemedBookingId" INTEGER,
    "redeemedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "RentalVoucher_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "RentalVoucher_discount_percent_check"
        CHECK ("discountPercent" BETWEEN 1 AND 100),
    CONSTRAINT "RentalVoucher_redemption_pair_check"
        CHECK (("redeemedBookingId" IS NULL) = ("redeemedAt" IS NULL))
);

CREATE UNIQUE INDEX "RentalVoucher_code_key" ON "RentalVoucher"("code");
CREATE UNIQUE INDEX "RentalVoucher_sourceBookingId_key" ON "RentalVoucher"("sourceBookingId");
CREATE UNIQUE INDEX "RentalVoucher_redeemedBookingId_key" ON "RentalVoucher"("redeemedBookingId");
CREATE INDEX "RentalVoucher_recipientId_redeemedBookingId_createdAt_idx"
    ON "RentalVoucher"("recipientId", "redeemedBookingId", "createdAt");

ALTER TABLE "RentalVoucher"
    ADD CONSTRAINT "RentalVoucher_recipientId_fkey"
        FOREIGN KEY ("recipientId") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE,
    ADD CONSTRAINT "RentalVoucher_sourceBookingId_fkey"
        FOREIGN KEY ("sourceBookingId") REFERENCES "Booking"("id") ON DELETE RESTRICT ON UPDATE CASCADE,
    ADD CONSTRAINT "RentalVoucher_redeemedBookingId_fkey"
        FOREIGN KEY ("redeemedBookingId") REFERENCES "Booking"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

ALTER TABLE "Booking"
    ADD CONSTRAINT "Booking_appliedVoucherId_fkey"
        FOREIGN KEY ("appliedVoucherId") REFERENCES "RentalVoucher"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
