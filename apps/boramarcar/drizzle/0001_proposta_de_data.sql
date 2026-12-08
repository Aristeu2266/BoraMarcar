ALTER TYPE "public"."proposal_field" ADD VALUE 'date';--> statement-breakpoint
ALTER TABLE "proposals" DROP CONSTRAINT "proposals_value_matches_field";--> statement-breakpoint
ALTER TABLE "proposals" ADD COLUMN "new_date" date;--> statement-breakpoint
ALTER TABLE "proposals" ADD CONSTRAINT "proposals_value_matches_field" CHECK (("proposals"."field"::text = 'time' and "proposals"."new_time" is not null and "proposals"."new_place" is null and "proposals"."new_date" is null)
        or ("proposals"."field"::text = 'place' and "proposals"."new_place" is not null and "proposals"."new_time" is null and "proposals"."new_date" is null)
        or ("proposals"."field"::text = 'date' and "proposals"."new_date" is not null and "proposals"."new_place" is null));