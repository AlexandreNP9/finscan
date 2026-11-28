import { formatarBRL, formatarData } from '../../lib/moeda';
import type { PrecoPago, VariacaoPreco } from '../../lib/analises';

/** "R$ 4,99 · Mercado X, 03/10" (o ano só aparece se não for o atual). */
function Preco({ rotulo, preco, destaque }: { rotulo: string; preco: PrecoPago; destaque?: string }) {
  const data = formatarData(preco.data);
  const anoAtual = String(new Date().getFullYear());
  return (
    <div className="min-w-0">
      <dt className="text-[12px] text-texto-3">{rotulo}</dt>
      <dd className={`valor text-[15px] font-medium ${destaque ?? ''}`}>{formatarBRL(preco.valor)}</dd>
      <dd className="truncate text-[12px] text-texto-3" title={preco.estabelecimento}>
        {preco.estabelecimento} · {preco.data.startsWith(anoAtual) ? data.slice(0, 5) : data}
      </dd>
    </div>
  );
}

/**
 * Produtos comprados mais de uma vez cujo preço unitário mudou: menor, maior e último preço pago,
 * com onde e quando. Ajuda a ver onde está mais barato.
 */
export default function VariacaoPrecos({ variacoes }: { variacoes: VariacaoPreco[] }) {
  return (
    <section aria-labelledby="titulo-variacao">
      <h2 id="titulo-variacao" className="text-[15px] font-semibold">Variação de preço</h2>
      <p className="mt-0.5 text-[13px] text-texto-3">Preço unitário de produtos comprados mais de uma vez no período.</p>
      {variacoes.length === 0 ? (
        <p className="mt-3 text-[14px] text-texto-3">Nenhum produto com preço diferente entre as compras deste período.</p>
      ) : (
        <ul className="mt-2 divide-y divide-linha">
          {variacoes.map((v) => (
            <li key={`${v.produto.nome}|${v.produto.un}`} className="py-3">
              <div className="flex items-baseline justify-between gap-4">
                <span className="min-w-0 truncate text-[15px]">
                  {v.produto.nome}
                  {v.produto.un && <span className="text-texto-3"> · {v.produto.un.toLowerCase()}</span>}
                </span>
                <span className="shrink-0 rounded-full bg-alerta-suave px-2 py-0.5 text-[12px] font-semibold text-alerta tabular-nums">
                  +{Math.round(v.variacao * 100)}%
                </span>
              </div>
              <dl className="mt-1.5 grid grid-cols-3 gap-3">
                <Preco rotulo="Menor" preco={v.minimo} destaque="text-sucesso" />
                <Preco rotulo="Maior" preco={v.maximo} />
                <Preco rotulo="Último" preco={v.ultimo} />
              </dl>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
