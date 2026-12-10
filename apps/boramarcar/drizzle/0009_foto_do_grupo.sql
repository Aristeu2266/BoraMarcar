-- Foto do grupo (docs/adr/032): o id muda a cada troca, então o navegador nunca mostra a foto antiga do cache.
ALTER TABLE "groups" ADD COLUMN "photo_id" text;--> statement-breakpoint
CREATE UNIQUE INDEX "groups_photo_id_key" ON "groups" USING btree ("photo_id");