ALTER TABLE "itens" ADD COLUMN "acrescimo" boolean DEFAULT false NOT NULL;--> statement-breakpoint
-- Compras já salvas que custaram mais que a soma dos itens com desconto (taxa de serviço, frete…):
-- a diferença vira um item de acréscimo no fim, sem categoria, como faz a captura agora
-- (`distribuirDescontoDaNota()` em lib/desconto.ts). Compras sem itens ou com itens zerados ficam
-- de fora: nelas a diferença não é acréscimo, a nota é que não foi lida direito.
INSERT INTO "itens" ("transacao_id", "ordem", "codigo", "descricao", "qtd", "un", "vl_unit", "vl_total", "desconto", "acrescimo")
SELECT t."id", MAX(i."ordem") + 1, NULL, 'Acréscimos da nota', 1, 'UN',
	t."valor_total" - SUM(i."vl_total" - i."desconto"),
	t."valor_total" - SUM(i."vl_total" - i."desconto"),
	0, true
FROM "transacoes" t
JOIN "itens" i ON i."transacao_id" = t."id"
WHERE t."tipo" = 'saida'
GROUP BY t."id"
HAVING SUM(i."vl_total") > 0 AND t."valor_total" > SUM(i."vl_total" - i."desconto");
