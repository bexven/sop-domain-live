-- Ad budget: bills can be paid in parts, and every change is kept (who added, edited or deleted what).
CREATE TYPE "AdLogAction" AS ENUM ('ADDED', 'EDITED', 'DELETED');

CREATE TABLE "AdBillPayment" (
    "id" TEXT NOT NULL,
    "fundId" TEXT NOT NULL,
    "amountBdt" DECIMAL(14,2) NOT NULL,
    "paidOn" DATE NOT NULL,
    "reference" TEXT,
    "note" TEXT,
    "createdById" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "AdBillPayment_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "AdBudgetLog" (
    "id" TEXT NOT NULL,
    "action" "AdLogAction" NOT NULL,
    "item" TEXT NOT NULL,
    "changes" JSONB NOT NULL,
    "actorId" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "AdBudgetLog_pkey" PRIMARY KEY ("id")
);

CREATE INDEX "AdBillPayment_fundId_paidOn_idx" ON "AdBillPayment"("fundId", "paidOn");
CREATE INDEX "AdBudgetLog_createdAt_idx" ON "AdBudgetLog"("createdAt");

ALTER TABLE "AdBillPayment" ADD CONSTRAINT "AdBillPayment_fundId_fkey" FOREIGN KEY ("fundId") REFERENCES "AdPayment"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "AdBudgetLog" ADD CONSTRAINT "AdBudgetLog_actorId_fkey" FOREIGN KEY ("actorId") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- Bills already marked paid get one payment for the whole bill, on their paid day (the receive day if none was kept).
-- The bill is worked out the way the page shows it: credits at the fund's dollar rate (older funds: the credit's own rate) + fee.
INSERT INTO "AdBillPayment" ("id", "fundId", "amountBdt", "paidOn", "createdById", "createdAt", "updatedAt")
SELECT 'bill-' || f."id", f."id", b."bill", COALESCE(f."paidAt", f."paidOn"), f."createdById", f."updatedAt", CURRENT_TIMESTAMP
FROM "AdPayment" f
CROSS JOIN LATERAL (
    SELECT f."feeBdt" + COALESCE(SUM(ROUND(c."amount" * CASE WHEN a."currency" = 'BDT' THEN 1 ELSE COALESCE(f."usdRate", c."rateToBdt") END, 2)), 0) AS "bill"
    FROM "AdCredit" c JOIN "AdAccount" a ON a."id" = c."accountId"
    WHERE c."paymentId" = f."id"
) b
WHERE f."paid" AND b."bill" > 0;
