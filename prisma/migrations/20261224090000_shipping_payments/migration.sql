-- Shipping can be paid in installments, and a late shipment sends one alert.
CREATE TABLE "ShipmentPayment" (
    "id" TEXT NOT NULL,
    "shipmentId" TEXT NOT NULL,
    "amountBdt" DECIMAL(14,2) NOT NULL,
    "paidOn" DATE NOT NULL,
    "reference" TEXT,
    "note" TEXT,
    "createdById" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "ShipmentPayment_pkey" PRIMARY KEY ("id")
);
CREATE INDEX "ShipmentPayment_shipmentId_paidOn_idx" ON "ShipmentPayment"("shipmentId", "paidOn");
ALTER TABLE "ShipmentPayment" ADD CONSTRAINT "ShipmentPayment_shipmentId_fkey" FOREIGN KEY ("shipmentId") REFERENCES "Shipment"("id") ON DELETE CASCADE ON UPDATE CASCADE;

ALTER TABLE "Shipment" ADD COLUMN "lateNotifiedAt" TIMESTAMP(3);

-- Shipping already marked paid becomes one payment for the whole cost, on its paid day.
INSERT INTO "ShipmentPayment" ("id", "shipmentId", "amountBdt", "paidOn", "createdById", "createdAt", "updatedAt")
SELECT 'ship-' || "id", "id", "shippingCostBdt", COALESCE("shippingPaidOn", "orderedOn"), "createdById", "updatedAt", CURRENT_TIMESTAMP
FROM "Shipment" WHERE "shippingPaid" AND "shippingCostBdt" > 0;

-- Shipments already late count as alerted, so nobody gets a pile of alerts on the day of the update.
UPDATE "Shipment" SET "lateNotifiedAt" = CURRENT_TIMESTAMP WHERE NOT "arrived" AND "estimatedDeliveryOn" < CURRENT_DATE;
