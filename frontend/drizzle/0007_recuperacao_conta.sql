CREATE TABLE "tentativas_auth" (
	"id" serial PRIMARY KEY NOT NULL,
	"tipo" text NOT NULL,
	"chave" text NOT NULL,
	"criado_em" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "tokens_redefinicao" (
	"id" serial PRIMARY KEY NOT NULL,
	"usuario_id" integer NOT NULL,
	"token_hash" text NOT NULL,
	"expira_em" timestamp with time zone NOT NULL,
	"usado_em" timestamp with time zone,
	"criado_em" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "tokens_redefinicao_token_hash_unique" UNIQUE("token_hash")
);
--> statement-breakpoint
ALTER TABLE "tokens_redefinicao" ADD CONSTRAINT "tokens_redefinicao_usuario_id_usuarios_id_fk" FOREIGN KEY ("usuario_id") REFERENCES "public"."usuarios"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "tentativas_auth_tipo_chave_idx" ON "tentativas_auth" USING btree ("tipo","chave","criado_em");--> statement-breakpoint
CREATE INDEX "tokens_redefinicao_usuario_id_idx" ON "tokens_redefinicao" USING btree ("usuario_id");