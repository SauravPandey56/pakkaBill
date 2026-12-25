-- What Razorpay has paid back, and until when a payment bought Premium.
ALTER TABLE "Payment" ADD COLUMN "refundedPaise" INTEGER NOT NULL DEFAULT 0,
                      ADD COLUMN "refundedAt" TIMESTAMP(3),
                      ADD COLUMN "periodEnd" TIMESTAMP(3);
ALTER TABLE "Payment" ADD CONSTRAINT "Payment_refund_within_amount" CHECK ("refundedPaise" >= 0 AND "refundedPaise" <= "amountPaise");

-- The newest payment of each subscription is the one that bought its present period.
UPDATE "Payment" SET "periodEnd" = "newest"."currentPeriodEnd"
FROM (
  SELECT DISTINCT ON ("Payment"."subscriptionId") "Payment"."id", "Subscription"."currentPeriodEnd"
  FROM "Payment" JOIN "Subscription" ON "Subscription"."id" = "Payment"."subscriptionId"
  WHERE "Payment"."status" = 'CAPTURED'
  ORDER BY "Payment"."subscriptionId", "Payment"."paidAt" DESC NULLS LAST
) AS "newest"
WHERE "Payment"."id" = "newest"."id";
