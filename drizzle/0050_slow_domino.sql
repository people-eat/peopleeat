-- Keep the newest open request when a voucher or promo is already on more than one.
UPDATE "BookingRequests" AS older
SET "giftCardId" = NULL
WHERE older."giftCardId" IS NOT NULL
  AND older."canceledAt" IS NULL
  AND EXISTS (
    SELECT 1
    FROM "BookingRequests" AS newer
    WHERE newer."giftCardId" = older."giftCardId"
      AND newer."canceledAt" IS NULL
      AND (newer."createdAt", newer."bookingRequestId") > (older."createdAt", older."bookingRequestId")
  );--> statement-breakpoint
UPDATE "BookingRequests" AS older
SET "promoCodeId" = NULL
WHERE older."promoCodeId" IS NOT NULL
  AND older."canceledAt" IS NULL
  AND EXISTS (
    SELECT 1
    FROM "BookingRequests" AS newer
    WHERE newer."promoCodeId" = older."promoCodeId"
      AND newer."canceledAt" IS NULL
      AND (newer."createdAt", newer."bookingRequestId") > (older."createdAt", older."bookingRequestId")
  );--> statement-breakpoint
CREATE UNIQUE INDEX "BookingRequests_giftCardId_open_uidx" ON "BookingRequests" USING btree ("giftCardId") WHERE "BookingRequests"."giftCardId" is not null and "BookingRequests"."canceledAt" is null;--> statement-breakpoint
CREATE UNIQUE INDEX "BookingRequests_promoCodeId_open_uidx" ON "BookingRequests" USING btree ("promoCodeId") WHERE "BookingRequests"."promoCodeId" is not null and "BookingRequests"."canceledAt" is null;