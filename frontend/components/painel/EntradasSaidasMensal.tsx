"use client";

import { useState } from 'react';
import { formatarBRL, mesCurto, nomeMes } from '../../lib/moeda';
import type { EntradasSaidasMes } from '../../lib/analises';

const ALTURA = 120; // px da área das colunas
const COR_ENTRADAS = 'var(--color-serie-3)';
const COR_SAIDAS = 'var(--color-serie-1)';

const saldoTexto = (v: number) => `${v < 0 ? '−' : '+'}${formatarBRL(Math.abs(v))}`;

/**
 * Entradas e saídas lado a lado, mês a mês (colunas agrupadas, um só eixo). Dica com entradas,
 * saídas e saldo do mês; clicar seleciona o mês no painel. Legenda sempre visível (duas séries).
 */
export default function EntradasSaidasMensal({
  pontos,
  selecionado,
  podeSelecionar,
  aoSelecionar,
}: {
  pontos: EntradasSaidasMes[];
  selecionado: string;
  podeSelecionar: (mes: string) => boolean;
  aoSelecionar: (mes: string) => void;
}) {
  const [ativo, setAtivo] = useState<string | null>(null);
  const maior = Math.max(...pontos.flatMap((p) => [p.entradas, p.saidas]), 1);
  const altura = (v: number) => (v > 0 ? Math.max((v / maior) * ALTURA, 3) : 0);

  return (
    <section aria-labelledby="titulo-entradas-saidas">
      <div className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1">
        <h2 id="titulo-entradas-saidas" className="text-[15px] font-semibold">Entradas × saídas</h2>
        <ul className="flex gap-4 text-[13px] text-texto-2" aria-label="Legenda">
          <li className="flex items-center gap-1.5"><span aria-hidden className="h-3 w-3 rounded-sm" style={{ background: COR_ENTRADAS }} />Entradas</li>
          <li className="flex items-center gap-1.5"><span aria-hidden className="h-3 w-3 rounded-sm" style={{ background: COR_SAIDAS }} />Saídas</li>
        </ul>
      </div>
      <div className="mt-2 pt-12 flex items-end gap-1" onPointerLeave={() => setAtivo(null)}>
        {pontos.map((p, i) => {
          const escolhido = p.mes === selecionado;
          const clicavel = podeSelecionar(p.mes) && !escolhido;
          const saldo = p.entradas - p.saidas;
          const topo = Math.max(altura(p.entradas), altura(p.saidas));
          return (
            <div key={p.mes} className="relative flex-1 min-w-0">
              <button
                type="button"
                aria-label={`${nomeMes(p.mes)}: entradas ${formatarBRL(p.entradas)}, saídas ${formatarBRL(p.saidas)}, saldo ${saldoTexto(saldo)}`}
                aria-current={escolhido ? 'date' : undefined}
                aria-disabled={!clicavel}
                onClick={() => clicavel && aoSelecionar(p.mes)}
                onPointerEnter={() => setAtivo(p.mes)}
                onFocus={() => setAtivo(p.mes)}
                onBlur={() => setAtivo(null)}
                className={`flex w-full flex-col items-center rounded-md pt-5 ${clicavel ? 'cursor-pointer hover:bg-black/[0.03]' : 'cursor-default'}`}
              >
                <span className="relative flex w-full items-end justify-center gap-[2px]" style={{ height: ALTURA }}>
                  {ativo === p.mes && (
                    <span
                      role="tooltip"
                      className={`pointer-events-none absolute z-10 whitespace-nowrap rounded-lg bg-texto px-2.5 py-1.5 text-left text-[13px] text-white shadow-sm ${i === 0 ? 'left-0' : i === pontos.length - 1 ? 'right-0' : ''}`}
                      style={{ bottom: topo + 6 }}
                    >
                      <span className="block font-semibold first-letter:uppercase">{nomeMes(p.mes)}</span>
                      <span className="block tabular-nums">Entradas {formatarBRL(p.entradas)}</span>
                      <span className="block tabular-nums">Saídas {formatarBRL(p.saidas)}</span>
                      <span className="block tabular-nums text-white/85">Saldo {saldoTexto(saldo)}</span>
                    </span>
                  )}
                  <span className="w-full max-w-4 rounded-t" style={{ height: altura(p.entradas), background: COR_ENTRADAS }} />
                  <span className="w-full max-w-4 rounded-t" style={{ height: altura(p.saidas), background: COR_SAIDAS }} />
                </span>
                <span className="mt-1.5 w-full border-t border-linha pt-1.5 text-[12px] text-texto-3">
                  <span className={escolhido ? 'font-semibold text-texto' : ''}>{mesCurto(p.mes)}</span>
                </span>
              </button>
            </div>
          );
        })}
      </div>
    </section>
  );
}
