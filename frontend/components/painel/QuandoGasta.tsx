"use client";

import { useState } from 'react';
import { formatarBRL } from '../../lib/moeda';
import type { Fatia } from '../../lib/analises';
import RankingBarras from './RankingBarras';

const ALTURA = 96; // px da área das colunas

const plural = (n: number, um: string, varios: string) => `${n} ${n === 1 ? um : varios}`;

/**
 * Gasto por dia da semana (colunas, o dia de maior gasto em destaque) e por faixa de horário
 * (barras com participação no total).
 */
export default function QuandoGasta({ dias, faixas, semHorario, total }: { dias: Fatia[]; faixas: Fatia[]; semHorario: number; total: number }) {
  const [ativo, setAtivo] = useState<string | null>(null);
  const maior = Math.max(...dias.map((d) => d.total), 0);
  const diaTopo = maior > 0 ? dias.find((d) => d.total === maior) : undefined;
  const faixasComCompra = faixas.filter((f) => f.compras > 0).sort((a, b) => b.total - a.total);

  return (
    <section aria-labelledby="titulo-quando">
      <h2 id="titulo-quando" className="text-[15px] font-semibold">Quando você gasta</h2>
      {diaTopo ? (
        <p className="mt-0.5 text-[13px] text-texto-3">
          Mais {diaTopo.frase}:{' '}
          {formatarBRL(diaTopo.total)} em {plural(diaTopo.compras, 'compra', 'compras')}.
        </p>
      ) : (
        <p className="mt-3 text-[14px] text-texto-3">Nenhuma compra neste período.</p>
      )}

      {diaTopo && (
        <div className="mt-2 pt-8 flex items-end gap-1" onPointerLeave={() => setAtivo(null)}>
          {dias.map((d, i) => {
            const altura = d.total > 0 ? Math.max((d.total / maior) * ALTURA, 3) : 0;
            const destaque = d === diaTopo;
            return (
              <div
                key={d.curto}
                role="img"
                tabIndex={0}
                aria-label={`${d.rotulo}: ${formatarBRL(d.total)}, ${plural(d.compras, 'compra', 'compras')}`}
                onPointerEnter={() => setAtivo(d.curto)}
                onFocus={() => setAtivo(d.curto)}
                onBlur={() => setAtivo(null)}
                className="relative flex-1 min-w-0 flex flex-col items-center rounded-md outline-offset-2"
              >
                <span className="relative flex w-full justify-center" style={{ height: ALTURA }}>
                  {ativo === d.curto && (
                    <span
                      role="tooltip"
                      className={`pointer-events-none absolute z-10 whitespace-nowrap rounded-lg bg-texto px-2.5 py-1.5 text-left text-[13px] text-white shadow-sm ${i === 0 ? 'left-0' : i === dias.length - 1 ? 'right-0' : ''}`}
                      style={{ bottom: altura + 6 }}
                    >
                      <span className="block font-semibold tabular-nums">{formatarBRL(d.total)}</span>
                      <span className="block text-white/75">{d.rotulo} · {plural(d.compras, 'compra', 'compras')}</span>
                    </span>
                  )}
                  <span
                    className={`absolute bottom-0 w-full max-w-6 rounded-t ${destaque ? 'bg-acao' : 'bg-linha-forte'}`}
                    style={{ height: altura }}
                  />
                </span>
                <span className="mt-1.5 w-full border-t border-linha pt-1.5 text-center text-[12px] text-texto-3">
                  <span className={destaque ? 'font-semibold text-texto' : ''}>{d.curto}</span>
                </span>
              </div>
            );
          })}
        </div>
      )}

      {faixasComCompra.length > 0 && (
        <div className="mt-6">
          <RankingBarras
            id="titulo-faixas"
            titulo="Por horário"
            total={total}
            vazio=""
            linhas={faixasComCompra.map((f) => ({ nome: f.rotulo, valor: f.total, detalhe: plural(f.compras, 'compra', 'compras') }))}
          />
          {semHorario > 0 && (
            <p className="mt-1 text-[13px] text-texto-3">{plural(semHorario, 'compra sem horário ficou', 'compras sem horário ficaram')} de fora.</p>
          )}
        </div>
      )}
    </section>
  );
}
