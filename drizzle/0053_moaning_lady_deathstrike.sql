CREATE TABLE "PartnerCooks" (
	"partnerId" varchar(20) NOT NULL,
	"cookId" varchar(20) NOT NULL,
	"position" integer NOT NULL
);
--> statement-breakpoint
CREATE TABLE "PartnerTestimonials" (
	"partnerId" varchar(20) NOT NULL,
	"testimonialType" varchar NOT NULL,
	"testimonialId" varchar(20) NOT NULL,
	"index" integer NOT NULL,
	CONSTRAINT "PartnerTestimonials_partnerId_testimonialType_testimonialId_pk" PRIMARY KEY("partnerId","testimonialType","testimonialId")
);
--> statement-breakpoint
ALTER TABLE "Partners" ADD COLUMN "pathName" varchar;--> statement-breakpoint
ALTER TABLE "Partners" ADD COLUMN "previousPathNames" text[] DEFAULT '{}' NOT NULL;--> statement-breakpoint
ALTER TABLE "Partners" ADD COLUMN "titleDe" varchar;--> statement-breakpoint
ALTER TABLE "Partners" ADD COLUMN "titleEn" varchar DEFAULT '' NOT NULL;--> statement-breakpoint
ALTER TABLE "Partners" ADD COLUMN "descriptionDe" varchar;--> statement-breakpoint
ALTER TABLE "Partners" ADD COLUMN "descriptionEn" varchar DEFAULT '' NOT NULL;--> statement-breakpoint
ALTER TABLE "Partners" ADD COLUMN "headlineDe" varchar;--> statement-breakpoint
ALTER TABLE "Partners" ADD COLUMN "headlineEn" varchar DEFAULT '' NOT NULL;--> statement-breakpoint
ALTER TABLE "Partners" ADD COLUMN "subHeadlineDe" varchar;--> statement-breakpoint
ALTER TABLE "Partners" ADD COLUMN "subHeadlineEn" varchar DEFAULT '' NOT NULL;--> statement-breakpoint
ALTER TABLE "Partners" ADD COLUMN "heroImageFileUploadId" varchar(20);--> statement-breakpoint
ALTER TABLE "Partners" ADD COLUMN "sections" jsonb DEFAULT '[]'::jsonb NOT NULL;--> statement-breakpoint
ALTER TABLE "Partners" ADD COLUMN "publishedAt" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "Partners" ADD COLUMN "firstSectionHeadlineDe" varchar DEFAULT '' NOT NULL;--> statement-breakpoint
ALTER TABLE "Partners" ADD COLUMN "firstSectionHeadlineEn" varchar DEFAULT '' NOT NULL;--> statement-breakpoint
ALTER TABLE "Partners" ADD COLUMN "firstSectionBodyDe" text DEFAULT '' NOT NULL;--> statement-breakpoint
ALTER TABLE "Partners" ADD COLUMN "firstSectionBodyEn" text DEFAULT '' NOT NULL;--> statement-breakpoint
ALTER TABLE "Partners" ADD COLUMN "firstSectionImageFileUploadId" varchar(20);--> statement-breakpoint
ALTER TABLE "Partners" ADD COLUMN "firstSectionCtaUrl" varchar;--> statement-breakpoint
ALTER TABLE "Partners" ADD COLUMN "promoCodeId" varchar(20);--> statement-breakpoint
ALTER TABLE "Partners" ADD COLUMN "heroImageOverlay" boolean DEFAULT true NOT NULL;--> statement-breakpoint
ALTER TABLE "Partners" ADD COLUMN "firstSectionImageOverlay" boolean DEFAULT true NOT NULL;--> statement-breakpoint
ALTER TABLE "Partners" ADD COLUMN "howItWorksAlternativeMedia" boolean DEFAULT false NOT NULL;--> statement-breakpoint
ALTER TABLE "Partners" ADD COLUMN "featuredCooksShowCity" boolean DEFAULT true NOT NULL;--> statement-breakpoint
ALTER TABLE "Partners" ADD COLUMN "locationAddress" jsonb;--> statement-breakpoint
-- First venue per partner: prefer partnerVenueId = partnerId (migrated 1:1), else oldest createdAt.
WITH first_venues AS (
	SELECT DISTINCT ON ("partnerId")
		"partnerId",
		"partnerVenueId",
		"pathName",
		"previousPathNames",
		"name",
		"titleDe",
		"titleEn",
		"descriptionDe",
		"descriptionEn",
		"headlineDe",
		"headlineEn",
		"subHeadlineDe",
		"subHeadlineEn",
		"heroImageFileUploadId",
		"sections",
		"publishedAt",
		"firstSectionHeadlineDe",
		"firstSectionHeadlineEn",
		"firstSectionBodyDe",
		"firstSectionBodyEn",
		"firstSectionImageFileUploadId",
		"firstSectionCtaUrl",
		"promoCodeId",
		"heroImageOverlay",
		"firstSectionImageOverlay",
		"howItWorksAlternativeMedia",
		"featuredCooksShowCity",
		"locationAddress"
	FROM "PartnerVenues"
	ORDER BY
		"partnerId",
		CASE WHEN "partnerVenueId" = "partnerId" THEN 0 ELSE 1 END,
		"createdAt" ASC
)
UPDATE "Partners" AS p
SET
	"pathName" = v."pathName",
	"previousPathNames" = v."previousPathNames",
	"titleDe" = v."titleDe",
	"titleEn" = v."titleEn",
	"descriptionDe" = v."descriptionDe",
	"descriptionEn" = v."descriptionEn",
	"headlineDe" = v."headlineDe",
	"headlineEn" = v."headlineEn",
	"subHeadlineDe" = v."subHeadlineDe",
	"subHeadlineEn" = v."subHeadlineEn",
	"heroImageFileUploadId" = v."heroImageFileUploadId",
	"sections" = v."sections",
	"publishedAt" = v."publishedAt",
	"firstSectionHeadlineDe" = v."firstSectionHeadlineDe",
	"firstSectionHeadlineEn" = v."firstSectionHeadlineEn",
	"firstSectionBodyDe" = v."firstSectionBodyDe",
	"firstSectionBodyEn" = v."firstSectionBodyEn",
	"firstSectionImageFileUploadId" = v."firstSectionImageFileUploadId",
	"firstSectionCtaUrl" = v."firstSectionCtaUrl",
	"promoCodeId" = v."promoCodeId",
	"heroImageOverlay" = v."heroImageOverlay",
	"firstSectionImageOverlay" = v."firstSectionImageOverlay",
	"howItWorksAlternativeMedia" = v."howItWorksAlternativeMedia",
	"featuredCooksShowCity" = v."featuredCooksShowCity",
	"locationAddress" = v."locationAddress"
FROM first_venues v
WHERE p."partnerId" = v."partnerId";
--> statement-breakpoint
-- Partners with no venues: draft defaults from company name.
UPDATE "Partners"
SET
	"pathName" = lower(regexp_replace(regexp_replace(trim("name"), '[^a-zA-Z0-9]+', '-', 'g'), '(^-+|-+$)', '', 'g'))
		|| '-' || "partnerId",
	"titleDe" = "name",
	"titleEn" = "name",
	"descriptionDe" = "name",
	"descriptionEn" = "name",
	"headlineDe" = "name",
	"headlineEn" = "name",
	"subHeadlineDe" = "name",
	"subHeadlineEn" = "name",
	"publishedAt" = NULL
WHERE "pathName" IS NULL;
--> statement-breakpoint
-- Copy cook assignments from first venue.
INSERT INTO "PartnerCooks" ("partnerId", "cookId", "position")
SELECT v."partnerId", c."cookId", c."position"
FROM (
	SELECT DISTINCT ON ("partnerId")
		"partnerId",
		"partnerVenueId"
	FROM "PartnerVenues"
	ORDER BY
		"partnerId",
		CASE WHEN "partnerVenueId" = "partnerId" THEN 0 ELSE 1 END,
		"createdAt" ASC
) v
INNER JOIN "PartnerVenueCooks" c ON c."partnerVenueId" = v."partnerVenueId"
ON CONFLICT DO NOTHING;
--> statement-breakpoint
-- Copy testimonial assignments from first venue.
INSERT INTO "PartnerTestimonials" ("partnerId", "testimonialType", "testimonialId", "index")
SELECT v."partnerId", t."testimonialType", t."testimonialId", t."index"
FROM (
	SELECT DISTINCT ON ("partnerId")
		"partnerId",
		"partnerVenueId"
	FROM "PartnerVenues"
	ORDER BY
		"partnerId",
		CASE WHEN "partnerVenueId" = "partnerId" THEN 0 ELSE 1 END,
		"createdAt" ASC
) v
INNER JOIN "PartnerVenueTestimonials" t ON t."partnerVenueId" = v."partnerVenueId"
ON CONFLICT DO NOTHING;
--> statement-breakpoint
ALTER TABLE "Partners" ALTER COLUMN "pathName" SET NOT NULL;--> statement-breakpoint
ALTER TABLE "Partners" ALTER COLUMN "titleDe" SET NOT NULL;--> statement-breakpoint
ALTER TABLE "Partners" ALTER COLUMN "descriptionDe" SET NOT NULL;--> statement-breakpoint
ALTER TABLE "Partners" ALTER COLUMN "headlineDe" SET NOT NULL;--> statement-breakpoint
ALTER TABLE "Partners" ALTER COLUMN "subHeadlineDe" SET NOT NULL;--> statement-breakpoint
ALTER TABLE "PartnerCooks" ADD CONSTRAINT "PartnerCooks_partnerId_Partners_partnerId_fk" FOREIGN KEY ("partnerId") REFERENCES "public"."Partners"("partnerId") ON DELETE cascade ON UPDATE cascade;--> statement-breakpoint
ALTER TABLE "PartnerCooks" ADD CONSTRAINT "PartnerCooks_cookId_Cooks_cookId_fk" FOREIGN KEY ("cookId") REFERENCES "public"."Cooks"("cookId") ON DELETE cascade ON UPDATE cascade;--> statement-breakpoint
ALTER TABLE "PartnerTestimonials" ADD CONSTRAINT "PartnerTestimonials_partnerId_Partners_partnerId_fk" FOREIGN KEY ("partnerId") REFERENCES "public"."Partners"("partnerId") ON DELETE cascade ON UPDATE cascade;--> statement-breakpoint
CREATE UNIQUE INDEX "PartnerCooks_pk" ON "PartnerCooks" USING btree ("partnerId","cookId");--> statement-breakpoint
CREATE INDEX "PartnerCooks_partnerId_idx" ON "PartnerCooks" USING btree ("partnerId");--> statement-breakpoint
CREATE INDEX "PartnerTestimonials_partnerId_idx" ON "PartnerTestimonials" USING btree ("partnerId");--> statement-breakpoint
ALTER TABLE "Partners" ADD CONSTRAINT "Partners_heroImageFileUploadId_FileUploads_fileUploadId_fk" FOREIGN KEY ("heroImageFileUploadId") REFERENCES "public"."FileUploads"("fileUploadId") ON DELETE set null ON UPDATE cascade;--> statement-breakpoint
ALTER TABLE "Partners" ADD CONSTRAINT "Partners_firstSectionImageFileUploadId_FileUploads_fileUploadId_fk" FOREIGN KEY ("firstSectionImageFileUploadId") REFERENCES "public"."FileUploads"("fileUploadId") ON DELETE set null ON UPDATE cascade;--> statement-breakpoint
ALTER TABLE "Partners" ADD CONSTRAINT "Partners_promoCodeId_PromoCodes_promoCodeId_fk" FOREIGN KEY ("promoCodeId") REFERENCES "public"."PromoCodes"("promoCodeId") ON DELETE set null ON UPDATE cascade;--> statement-breakpoint
CREATE UNIQUE INDEX "Partners_pathName_uidx" ON "Partners" USING btree ("pathName");--> statement-breakpoint
CREATE INDEX "Partners_publishedAt_idx" ON "Partners" USING btree ("publishedAt");--> statement-breakpoint
CREATE INDEX "Partners_promoCodeId_idx" ON "Partners" USING btree ("promoCodeId");
