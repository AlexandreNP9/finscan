"use client";

import { useState } from 'react';
import { formatarBRL, formatarData } from '../../lib/moeda';
import type { GastoDia } from '../../lib/analises';

const SEMANA = ['seg', 'ter', 'qua', 'qui', 'sex', 'sáb', 'dom'];
/** Um só tom, do claro ao escuro: quanto mais escuro, mais gastou (relativo ao maior dia do mês). */
const NIVEIS = ['var(--color-seq-1)', 'var(--color-seq-2)', 'var(--color-seq-3)', 'var(--color-seq-4)', 'var(--color-seq-5)'];

const plural = (n: number, um: string, varios: string) => `${n} ${n === 1 ? um : varios}`;

/**
 * Mapa de calor do mês: um quadrado por dia (semana começando na segunda), cor pelo gasto do dia.
 * Dica com total e nº de compras; clicar num dia com gasto abre as compras dele.
 */
export default function CalendarioGastos({
  mes,
  dias,
  fora,
  aoEscolherDia,
}: {
  mes: string;
  dias: Map<string, GastoDia>;
  fora: number;
  aoEscolherDia: (dia: string) => void;
}) {
  const [ativo, setAtivo] = useState<string | null>(null);
  const [ano, m] = mes.split('-').map(Number);
  const qtdDias = new Date(ano, m, 0).getDate();
  // getDay: 0 = domingo; aqui 0 = segunda.
  const vazios = (new Date(ano, m - 1, 1).getDay() + 6) % 7;
  const maior = Math.max(...Array.from(dias.values(), (d) => d.total), 0);
  // Escala de raiz quadrada: um gasto muito alto (ex.: aluguel) não deixa todos os outros dias na cor mais clara.
  const nivel = (total: number) => Math.min(NIVEIS.length - 1, Math.floor(Math.sqrt(total / maior) * NIVEIS.length - 1e-9));

  const celulas = Array.from({ length: qtdDias }, (_, i) => {
    const dia = `${mes}-${String(i + 1).padStart(2, '0')}`;
    return { dia, numero: i + 1, gasto: dias.get(dia) };
  });
  const diaMaior = maior > 0 ? celulas.find((c) => c.gasto?.total === maior) : undefined;

  return (
    <section aria-labelledby="titulo-calendario">
      <h2 id="titulo-calendario" className="text-[15px] font-semibold">Calendário de gastos</h2>
      {diaMaior ? (
        <p className="mt-0.5 text-[13px] text-texto-3">
          Dia de maior gasto: {formatarData(diaMaior.dia)}, {formatarBRL(maior)}.
        </p>
      ) : (
        <p className="mt-3 text-[14px] text-texto-3">Nenhuma compra com data neste mês.</p>
      )}

      {diaMaior && (
        <>
          <div className="mt-3 grid grid-cols-7 gap-1 max-w-md" onPointerLeave={() => setAtivo(null)}>
            {SEMANA.map((d) => (
              <span key={d} aria-hidden className="pb-1 text-center text-[11px] text-texto-3">{d}</span>
            ))}
            {Array.from({ length: vazios }, (_, i) => <span key={`vazio-${i}`} aria-hidden />)}
            {celulas.map((c, i) => {
              const n = c.gasto ? nivel(c.gasto.total) : -1;
              const coluna = (vazios + i) % 7;
              const rotulo = c.gasto
                ? `${formatarData(c.dia)}: ${formatarBRL(c.gasto.total)}, ${plural(c.gasto.compras.length, 'compra', 'compras')}`
                : `${formatarData(c.dia)}: sem gastos`;
              return (
                <button
                  key={c.dia}
                  type="button"
                  aria-label={rotulo}
                  disabled={!c.gasto}
                  onClick={() => c.gasto && aoEscolherDia(c.dia)}
                  onPointerEnter={() => setAtivo(c.dia)}
                  onFocus={() => setAtivo(c.dia)}
                  onBlur={() => setAtivo(null)}
                  className={`relative aspect-square rounded-md text-[11px] tabular-nums ${c.gasto ? 'cursor-pointer hover:ring-2 hover:ring-texto-3' : 'cursor-default bg-black/[0.04] text-texto-3'}`}
                  style={c.gasto ? { background: NIVEIS[n] } : undefined}
                >
                  {/* Número do dia em tinta de texto; nos dois tons mais escuros, branco para manter o contraste. */}
                  <span className={`absolute left-1.5 top-1 ${n >= 3 ? 'text-white' : c.gasto ? 'text-texto' : ''}`}>{c.numero}</span>
                  {ativo === c.dia && (
                    <span
                      role="tooltip"
                      className={`pointer-events-none absolute bottom-full z-10 mb-1.5 whitespace-nowrap rounded-lg bg-texto px-2.5 py-1.5 text-left text-[13px] text-white shadow-sm ${coluna < 2 ? 'left-0' : coluna > 4 ? 'right-0' : 'left-1/2 -translate-x-1/2'}`}
                    >
                      <span className="block font-semibold tabular-nums">{c.gasto ? formatarBRL(c.gasto.total) : 'Sem gastos'}</span>
                      <span className="block text-white/75">{formatarData(c.dia)}{c.gasto ? ` · ${plural(c.gasto.compras.length, 'compra', 'compras')}` : ''}</span>
                    </span>
                  )}
                </button>
              );
            })}
          </div>
          <div className="mt-2 flex items-center gap-1.5 text-[12px] text-texto-3" aria-hidden>
            <span>menos</span>
            {NIVEIS.map((cor) => <span key={cor} className="h-3 w-3 rounded-sm" style={{ background: cor }} />)}
            <span>mais</span>
          </div>
        </>
      )}
      {fora > 0 && (
        <p className="mt-2 text-[13px] text-texto-3">
          {plural(fora, 'compra conta', 'compras contam')} neste mês pelo mês de referência, mas com data fora dele, e não {fora === 1 ? 'aparece' : 'aparecem'} no calendário.
        </p>
      )}
    </section>
  );
}
