CREATE TABLE "pedidos_permissao" (
	"id" serial PRIMARY KEY NOT NULL,
	"grupo_id" integer NOT NULL,
	"usuario_id" integer NOT NULL,
	"permissao" text NOT NULL,
	"status" text DEFAULT 'pendente' NOT NULL,
	"criado_em" timestamp with time zone DEFAULT now() NOT NULL,
	"respondido_em" timestamp with time zone
);
--> statement-breakpoint
ALTER TABLE "pedidos_permissao" ADD CONSTRAINT "pedidos_permissao_grupo_id_grupos_id_fk" FOREIGN KEY ("grupo_id") REFERENCES "public"."grupos"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "pedidos_permissao" ADD CONSTRAINT "pedidos_permissao_usuario_id_usuarios_id_fk" FOREIGN KEY ("usuario_id") REFERENCES "public"."usuarios"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "pedidos_permissao_pendente_unique" ON "pedidos_permissao" USING btree ("grupo_id","usuario_id","permissao") WHERE "pedidos_permissao"."status" = 'pendente';--> statement-breakpoint
CREATE INDEX "pedidos_permissao_grupo_status_idx" ON "pedidos_permissao" USING btree ("grupo_id","status");