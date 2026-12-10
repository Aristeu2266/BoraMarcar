-- Calendário com vários grupos (docs/adr/028): cada membro liga e desliga os grupos no calendário,
-- e cada disponibilidade diz para quais grupos vale ("Todos" é a flag all_groups).
CREATE TABLE "availability_groups" (
	"user_id" uuid NOT NULL,
	"day" date NOT NULL,
	"group_id" uuid NOT NULL,
	CONSTRAINT "availability_groups_user_id_day_group_id_pk" PRIMARY KEY("user_id","day","group_id")
);
--> statement-breakpoint
ALTER TABLE "availabilities" ADD COLUMN "all_groups" boolean DEFAULT true NOT NULL;--> statement-breakpoint
ALTER TABLE "group_members" ADD COLUMN "visible_in_calendar" boolean DEFAULT true NOT NULL;--> statement-breakpoint
ALTER TABLE "availability_groups" ADD CONSTRAINT "availability_groups_availability_fk" FOREIGN KEY ("user_id","day") REFERENCES "public"."availabilities"("user_id","day") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "availability_groups" ADD CONSTRAINT "availability_groups_membership_fk" FOREIGN KEY ("group_id","user_id") REFERENCES "public"."group_members"("group_id","user_id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "availability_groups_group_id_idx" ON "availability_groups" USING btree ("group_id");