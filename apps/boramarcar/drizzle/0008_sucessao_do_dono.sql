-- Saída do dono: sucessão ou apagamento do grupo, e a opção de receber grupos (docs/adr/031).
ALTER TYPE "public"."notification_type" ADD VALUE 'group_inherited';--> statement-breakpoint
ALTER TYPE "public"."notification_type" ADD VALUE 'group_deleted';--> statement-breakpoint
ALTER TABLE "users" ADD COLUMN "allow_group_transfers" boolean DEFAULT true NOT NULL;