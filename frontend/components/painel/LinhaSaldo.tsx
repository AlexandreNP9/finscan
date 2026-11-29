"use client";

import { useState, type KeyboardEvent, type PointerEvent } from 'react';
import { formatarData } from '../../lib/moeda';
import { formatarSaldo } from '../SaldosContas';
import type { PontoSaldo } from '../../lib/extrato';

const LARGURA = 600; // unidades do viewBox; o SVG estica na largura do contêiner
const ALTURA = 140;

/**
 * Saldo de uma conta ao fim de cada dia (linha em degrau: o saldo só muda quando há movimento).
 * Uma série, sem legenda; linha de zero quando o saldo cruza o negativo. Dica com data e saldo
 * no hover, no toque ou pelas setas do teclado.
 */
export default function LinhaSaldo({ pontos, className = '' }: { pontos: PontoSaldo[]; className?: string }) {
  const [ativo, setAtivo] = useState<number | null>(null);
  const valores = pontos.map((p) => p.saldo);
  let menor = Math.min(...valores);
  let maior = Math.max(...valores);
  if (menor === maior) { menor -= 1; maior += 1; }
  const folga = (maior - menor) * 0.08;
  const baixo = menor - folga;
  const alto = maior + folga;

  const x = (i: number) => (pontos.length === 1 ? 0 : (i / (pontos.length - 1)) * LARGURA);
  const y = (v: number) => ALTURA - ((v - baixo) / (alto - baixo)) * ALTURA;
  const caminho = pontos.map((p, i) => (i === 0 ? `M0 ${y(p.saldo)}` : `H${x(i)} V${y(p.saldo)}`)).join(' ');
  const cruzaZero = baixo < 0 && alto > 0;

  const escolherPeloPonteiro = (e: PointerEvent<HTMLDivElement>) => {
    const caixa = e.currentTarget.getBoundingClientRect();
    const fracao = Math.min(Math.max((e.clientX - caixa.left) / caixa.width, 0), 1);
    setAtivo(Math.round(fracao * (pontos.length - 1)));
  };
  const teclado = (e: KeyboardEvent<HTMLDivElement>) => {
    if (e.key !== 'ArrowLeft' && e.key !== 'ArrowRight') return;
    e.preventDefault();
    const atual = ativo ?? pontos.length - 1;
    setAtivo(Math.min(Math.max(atual + (e.key === 'ArrowRight' ? 1 : -1), 0), pontos.length - 1));
  };

  const primeiro = pontos[0];
  const ultimo = pontos[pontos.length - 1];
  const p = ativo === null ? null : pontos[ativo];
  const pct = (i: number) => (pontos.length === 1 ? 0 : (i / (pontos.length - 1)) * 100);
  const resumo =
    `Saldo de ${formatarSaldo(primeiro.saldo)} em ${formatarData(primeiro.dia)} a ${formatarSaldo(ultimo.saldo)} em ${formatarData(ultimo.dia)}; ` +
    `mínimo ${formatarSaldo(Math.min(...valores))}, máximo ${formatarSaldo(Math.max(...valores))}. Use as setas para percorrer os dias.`;

  return (
    <figure className={className}>
      <figcaption className="text-[13px] font-medium text-texto-2">Saldo no tempo</figcaption>
      <div className="mt-2 flex gap-2">
        {/* Eixo y recessivo: só o maior e o menor valor. */}
        <div className="flex flex-col justify-between text-right text-[11px] text-texto-3 tabular-nums" style={{ height: ALTURA }} aria-hidden>
          <span>{formatarSaldo(maior)}</span>
          <span>{formatarSaldo(menor)}</span>
        </div>
        <div className="flex-1 min-w-0">
        <div
          role="img"
          aria-label={resumo}
          tabIndex={0}
          onPointerMove={escolherPeloPonteiro}
          onPointerDown={escolherPeloPonteiro}
          onPointerLeave={() => setAtivo(null)}
          onKeyDown={teclado}
          onBlur={() => setAtivo(null)}
          className="relative cursor-crosshair rounded outline-offset-4 touch-none"
          style={{ height: ALTURA }}
        >
          <svg viewBox={`0 0 ${LARGURA} ${ALTURA}`} preserveAspectRatio="none" className="absolute inset-0 h-full w-full overflow-visible" aria-hidden>
            <line x1="0" x2={LARGURA} y1={ALTURA} y2={ALTURA} stroke="var(--color-linha)" vectorEffect="non-scaling-stroke" />
            {cruzaZero && (
              <line x1="0" x2={LARGURA} y1={y(0)} y2={y(0)} stroke="var(--color-linha-forte)" strokeDasharray="4 4" vectorEffect="non-scaling-stroke" />
            )}
            <path d={caminho} fill="none" stroke="var(--color-acao)" strokeWidth="2" strokeLinejoin="round" vectorEffect="non-scaling-stroke" />
            {p && <line x1={x(ativo!)} x2={x(ativo!)} y1="0" y2={ALTURA} stroke="var(--color-texto-3)" vectorEffect="non-scaling-stroke" />}
          </svg>
          {cruzaZero && (
            <span className="pointer-events-none absolute right-0 -translate-y-full text-[11px] text-texto-3" style={{ top: y(0) }} aria-hidden>R$ 0</span>
          )}
          {p && (
            <>
              {/* Ponto em HTML (no SVG esticado ele ficaria oval), com anel da cor da superfície. */}
              <span
                className="pointer-events-none absolute h-2.5 w-2.5 -translate-x-1/2 -translate-y-1/2 rounded-full bg-acao ring-2 ring-superficie"
                style={{ left: `${pct(ativo!)}%`, top: y(p.saldo) }}
              />
              <span
                role="tooltip"
                aria-live="polite"
                className="pointer-events-none absolute -top-2 z-10 -translate-y-full whitespace-nowrap rounded-lg bg-texto px-2.5 py-1.5 text-[13px] text-white shadow-sm"
                style={pct(ativo!) > 60 ? { right: `${100 - pct(ativo!)}%` } : { left: `${pct(ativo!)}%` }}
              >
                <span className="block font-semibold tabular-nums">{formatarSaldo(p.saldo)}</span>
                <span className="block text-white/75">{formatarData(p.dia)}</span>
              </span>
            </>
          )}
        </div>
        <div className="mt-1 flex justify-between text-[11px] text-texto-3 tabular-nums" aria-hidden>
          <span>{formatarData(primeiro.dia)}</span>
          <span>{formatarData(ultimo.dia)}</span>
        </div>
        </div>
      </div>
    </figure>
  );
}
