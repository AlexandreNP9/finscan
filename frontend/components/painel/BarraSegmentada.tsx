"use client";

import { useState } from 'react';
import { formatarBRL } from '../../lib/moeda';
import { OUTRAS, type Linha } from '../../lib/analises';

/** Cor de cada parte, na ordem fixa da paleta; "Outras" (resto agrupado) é neutro. */
const CORES = ['var(--color-serie-1)', 'var(--color-serie-2)', 'var(--color-serie-3)', 'var(--color-serie-4)', 'var(--color-serie-5)'];
const corDa = (parte: Linha, i: number) => (parte.nome === OUTRAS ? 'var(--color-serie-outros)' : CORES[i % CORES.length]);

const pctTexto = (p: number) => (p > 0 && p < 1 ? '<1%' : `${Math.round(p)}%`);

/**
 * "Para onde foi o dinheiro": um total dividido em até 6 partes, lido de relance. Blocos com 2px
 * de espaço entre si, % escrito no bloco quando cabe, legenda com nome e valor (a identidade
 * nunca depende só da cor) e tabela para leitores de tela. Clicar numa categoria abre o detalhe.
 */
export default function BarraSegmentada({ partes, total, aoClicar }: { partes: Linha[]; total: number; aoClicar: (nome: string) => void }) {
  const [ativa, setAtiva] = useState<string | null>(null);
  if (total <= 0 || partes.length === 0) return null;
  const pct = (v: number) => (v / total) * 100;
  const clicavel = (p: Linha) => p.nome !== OUTRAS;

  return (
    <section aria-labelledby="titulo-composicao">
      <div className="flex flex-wrap items-baseline justify-between gap-x-4">
        <h2 id="titulo-composicao" className="text-[15px] font-semibold">Para onde foi o dinheiro</h2>
        <p className="text-[14px] text-texto-3 tabular-nums">{formatarBRL(total)}</p>
      </div>

      <div className="relative mt-3 flex h-11 gap-[2px]" aria-hidden onPointerLeave={() => setAtiva(null)}>
        {partes.map((p, i) => {
          const largura = pct(p.valor);
          return (
            <button
              key={p.nome}
              type="button"
              tabIndex={-1}
              onClick={() => clicavel(p) && aoClicar(p.nome)}
              onPointerEnter={() => setAtiva(p.nome)}
              className={`relative h-full min-w-[3px] first:rounded-l last:rounded-r ${clicavel(p) ? 'cursor-pointer hover:opacity-85' : 'cursor-default'}`}
              style={{ flexBasis: `${largura}%`, flexGrow: 0, flexShrink: 1, background: corDa(p, i) }}
            >
              {largura >= 9 && <span className="absolute inset-0 flex items-center justify-center text-[12px] font-semibold text-texto">{pctTexto(largura)}</span>}
              {ativa === p.nome && (
                <span
                  role="tooltip"
                  className={`pointer-events-none absolute bottom-full z-10 mb-2 whitespace-nowrap rounded-lg bg-texto px-2.5 py-1.5 text-left text-[13px] text-white shadow-sm ${i === 0 ? 'left-0' : i === partes.length - 1 ? 'right-0' : 'left-1/2 -translate-x-1/2'}`}
                >
                  <span className="block font-semibold">{p.nome}</span>
                  <span className="block tabular-nums text-white/85">{formatarBRL(p.valor)} · {pctTexto(largura)}</span>
                </span>
              )}
            </button>
          );
        })}
      </div>

      {/* Legenda: também é o caminho acessível por teclado para o detalhe de cada categoria. */}
      <ul className="mt-3 grid gap-x-8 gap-y-1 sm:grid-cols-2">
        {partes.map((p, i) => {
          const conteudo = (
            <>
              <span aria-hidden className="h-3 w-3 shrink-0 rounded-sm" style={{ background: corDa(p, i) }} />
              <span className="min-w-0 flex-1 truncate text-left text-texto-2">{p.nome}</span>
              <span className="tabular-nums text-texto">{formatarBRL(p.valor)}</span>
              <span className="w-10 text-right tabular-nums text-texto-3">{pctTexto(pct(p.valor))}</span>
            </>
          );
          return (
            <li key={p.nome}>
              {clicavel(p) ? (
                <button type="button" onClick={() => aoClicar(p.nome)} className="flex w-full min-h-9 items-center gap-2 rounded text-[14px] hover:bg-black/[0.03]">
                  {conteudo}
                </button>
              ) : (
                <div className="flex min-h-9 items-center gap-2 text-[14px]">{conteudo}</div>
              )}
            </li>
          );
        })}
      </ul>
    </section>
  );
}
