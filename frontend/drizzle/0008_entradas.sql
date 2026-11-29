CREATE TABLE "categorias_entrada" (
	"id" serial PRIMARY KEY NOT NULL,
	"usuario_id" integer,
	"grupo_id" integer,
	"nome" text NOT NULL,
	"ordem" integer DEFAULT 0 NOT NULL,
	CONSTRAINT "categorias_entrada_dono_nome_unique" UNIQUE NULLS NOT DISTINCT("usuario_id","grupo_id","nome")
);
--> statement-breakpoint
ALTER TABLE "transacoes" ADD COLUMN "tipo" text DEFAULT 'saida' NOT NULL;--> statement-breakpoint
ALTER TABLE "transacoes" ADD COLUMN "categoria_entrada_id" integer;--> statement-breakpoint
ALTER TABLE "categorias_entrada" ADD CONSTRAINT "categorias_entrada_usuario_id_usuarios_id_fk" FOREIGN KEY ("usuario_id") REFERENCES "public"."usuarios"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "categorias_entrada" ADD CONSTRAINT "categorias_entrada_grupo_id_grupos_id_fk" FOREIGN KEY ("grupo_id") REFERENCES "public"."grupos"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "categorias_entrada_usuario_id_idx" ON "categorias_entrada" USING btree ("usuario_id");--> statement-breakpoint
CREATE INDEX "categorias_entrada_grupo_id_idx" ON "categorias_entrada" USING btree ("grupo_id");--> statement-breakpoint
ALTER TABLE "transacoes" ADD CONSTRAINT "transacoes_categoria_entrada_id_categorias_entrada_id_fk" FOREIGN KEY ("categoria_entrada_id") REFERENCES "public"."categorias_entrada"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
-- Categorias de entrada padrão (CATEGORIAS_ENTRADA_PADRAO) para as contas e grupos ativos que já
-- existiam; os novos as recebem na criação.
INSERT INTO "categorias_entrada" ("usuario_id", "grupo_id", "nome", "ordem")
SELECT d.usuario_id, d.grupo_id, c.nome, c.ordem - 1
FROM (
	SELECT "id" AS usuario_id, NULL::integer AS grupo_id FROM "usuarios"
	UNION ALL
	SELECT NULL::integer, "id" FROM "grupos" WHERE "finalizado_em" IS NULL
) d
CROSS JOIN unnest(ARRAY['Salário', 'Freelance e serviços', 'Vendas', 'Reembolsos', 'Rendimentos', 'Presentes e doações', 'Outros']) WITH ORDINALITY AS c(nome, ordem);
