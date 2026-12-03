ALTER TABLE "BookingRequestOffers" ADD COLUMN "cookInvoiceRequestedAt" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "BookingRequestOffers" ADD COLUMN "customerInvoiceRequestedAt" timestamp with time zone;--> statement-breakpoint
CREATE INDEX "BookingRequestOffers_cookInvoiceRequestedAt_idx" ON "BookingRequestOffers" USING btree ("cookInvoiceRequestedAt");--> statement-breakpoint
CREATE INDEX "BookingRequestOffers_customerInvoiceRequestedAt_idx" ON "BookingRequestOffers" USING btree ("customerInvoiceRequestedAt");