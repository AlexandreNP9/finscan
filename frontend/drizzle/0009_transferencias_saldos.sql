ALTER TABLE "agentes" ADD COLUMN "saldo_inicial" numeric(12, 2);--> statement-breakpoint
ALTER TABLE "agentes" ADD COLUMN "saldo_inicial_em" date;--> statement-breakpoint
ALTER TABLE "transacoes" ADD COLUMN "agente_destino_id" integer;--> statement-breakpoint
ALTER TABLE "transacoes" ADD CONSTRAINT "transacoes_agente_destino_id_agentes_id_fk" FOREIGN KEY ("agente_destino_id") REFERENCES "public"."agentes"("id") ON DELETE set null ON UPDATE no action;