ALTER TABLE "itens" ADD COLUMN "desconto" numeric(12, 2) DEFAULT '0' NOT NULL;--> statement-breakpoint
-- Compras já salvas: a captura descartava o desconto, então a nota ficou com o valor pago
-- (`valor_total`, já com desconto) e os itens com o valor bruto. O desconto é a diferença (ou o
-- `transacoes.desconto`, se houver), rateado entre os itens proporcionalmente ao valor, em
-- centavos e pelo maior resto, como `ratearDesconto()` em lib/desconto.ts.
WITH alvo AS (
	SELECT t."id",
		LEAST(
			ROUND(CASE WHEN t."desconto" > 0 THEN t."desconto" ELSE SUM(i."vl_total") - t."valor_total" END * 100),
			ROUND(SUM(i."vl_total") * 100)
		)::bigint AS desconto_c,
		ROUND(SUM(i."vl_total") * 100)::bigint AS soma_c
	FROM "transacoes" t
	JOIN "itens" i ON i."transacao_id" = t."id"
	WHERE t."tipo" = 'saida' AND i."vl_total" >= 0
	GROUP BY t."id"
	HAVING (t."desconto" > 0 OR SUM(i."vl_total") > t."valor_total") AND SUM(i."vl_total") > 0
),
partes AS (
	SELECT i."id", i."transacao_id", a.desconto_c,
		(ROUND(i."vl_total" * 100)::bigint * a.desconto_c) / a.soma_c AS inteiro,
		(ROUND(i."vl_total" * 100)::bigint * a.desconto_c) % a.soma_c AS resto,
		i."ordem"
	FROM "itens" i
	JOIN alvo a ON a."id" = i."transacao_id"
),
ranqueadas AS (
	SELECT p.*,
		ROW_NUMBER() OVER (PARTITION BY p."transacao_id" ORDER BY p.resto DESC, p."ordem", p."id") AS posicao,
		p.desconto_c - SUM(p.inteiro) OVER (PARTITION BY p."transacao_id") AS sobra
	FROM partes p
)
UPDATE "itens" i
SET "desconto" = (r.inteiro + CASE WHEN r.posicao <= r.sobra THEN 1 ELSE 0 END) / 100.0
FROM ranqueadas r
WHERE r."id" = i."id";
--> statement-breakpoint
UPDATE "transacoes" t
SET "desconto" = s.total
FROM (SELECT "transacao_id", SUM("desconto") AS total FROM "itens" GROUP BY "transacao_id") s
WHERE s."transacao_id" = t."id" AND t."tipo" = 'saida';
