-- Wipe aprovado (docs/adr/027): até aqui o banco só tinha dados de teste. Apaga rolês, disponibilidades,
-- sessões e todas as contas, menos o admin. Sem conversão: os grupos começam do zero.
TRUNCATE TABLE "notifications", "comments", "proposal_votes", "proposals", "attendances", "events", "availabilities", "sessions" RESTART IDENTITY;--> statement-breakpoint
DELETE FROM "users" WHERE "role" <> 'admin';--> statement-breakpoint
CREATE TYPE "public"."group_policy" AS ENUM('anyone', 'selected', 'owner');--> statement-breakpoint
CREATE TYPE "public"."visibility" AS ENUM('group');--> statement-breakpoint
CREATE TABLE "group_members" (
	"group_id" uuid NOT NULL,
	"user_id" uuid NOT NULL,
	"joined_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "group_members_group_id_user_id_pk" PRIMARY KEY("group_id","user_id")
);
--> statement-breakpoint
CREATE TABLE "groups" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"name" text NOT NULL,
	"description" text DEFAULT '' NOT NULL,
	"owner_id" uuid NOT NULL,
	"create_event_policy" "group_policy" DEFAULT 'anyone' NOT NULL,
	"create_invite_policy" "group_policy" DEFAULT 'anyone' NOT NULL,
	"visibility" "visibility" DEFAULT 'group' NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"deleted_at" timestamp with time zone
);
--> statement-breakpoint
ALTER TABLE "users" ALTER COLUMN "status" SET DATA TYPE text;--> statement-breakpoint
ALTER TABLE "users" ALTER COLUMN "status" SET DEFAULT 'approved'::text;--> statement-breakpoint
DROP TYPE "public"."user_status";--> statement-breakpoint
CREATE TYPE "public"."user_status" AS ENUM('approved', 'disabled', 'deleted');--> statement-breakpoint
ALTER TABLE "users" ALTER COLUMN "status" SET DEFAULT 'approved'::"public"."user_status";--> statement-breakpoint
ALTER TABLE "users" ALTER COLUMN "status" SET DATA TYPE "public"."user_status" USING "status"::"public"."user_status";--> statement-breakpoint
ALTER TABLE "events" ADD COLUMN "group_id" uuid NOT NULL;--> statement-breakpoint
ALTER TABLE "events" ADD COLUMN "visibility" "visibility" DEFAULT 'group' NOT NULL;--> statement-breakpoint
ALTER TABLE "group_members" ADD CONSTRAINT "group_members_group_id_groups_id_fk" FOREIGN KEY ("group_id") REFERENCES "public"."groups"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "group_members" ADD CONSTRAINT "group_members_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "groups" ADD CONSTRAINT "groups_owner_id_users_id_fk" FOREIGN KEY ("owner_id") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "group_members_user_id_idx" ON "group_members" USING btree ("user_id");--> statement-breakpoint
CREATE INDEX "groups_owner_id_idx" ON "groups" USING btree ("owner_id");--> statement-breakpoint
CREATE UNIQUE INDEX "groups_owner_name_key" ON "groups" USING btree ("owner_id",lower("name")) WHERE "groups"."deleted_at" is null;--> statement-breakpoint
ALTER TABLE "events" ADD CONSTRAINT "events_group_id_groups_id_fk" FOREIGN KEY ("group_id") REFERENCES "public"."groups"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "events_group_id_idx" ON "events" USING btree ("group_id");