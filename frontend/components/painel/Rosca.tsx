"use client";

import { useEffect, useRef, useState } from 'react';
import { formatarBRL } from '../../lib/moeda';
import { OUTRAS, type Linha } from '../../lib/analises';

// Geometria em px reais: o SVG tem a largura medida do contêiner (até 440), então o texto fica
// sempre em 12/11px. Em telas estreitas a rosca encolhe e os nomes são cortados mais cedo.
const LARGURA_MAX = 440;
const ALTURA = 250;
const ESPACO_ROTULO = 30; // altura mínima entre dois rótulos do mesmo lado
// Largura média de uma letra do nome (12px, peso médio), com folga maior nas telas estreitas.
const PX_POR_LETRA = 6.3;
const PX_POR_LETRA_ESTREITO = 7;

type Geometria = {
  largura: number;
  cx: number;
  cy: number;
  r: number; // raio externo
  rInterno: number; // ~62% do externo
  cotovelo: number; // onde a linha-guia dobra
  xRotulo: number; // distância horizontal do centro até o fim da linha-guia
  maxNome: number; // letras do nome antes do "…"
  estreito: boolean; // sem centavos no valor do rótulo
  soPct: boolean; // tela muito estreita: o rótulo traz só a %
};

function geometria(largura: number): Geometria {
  const l = Math.min(Math.max(largura, 280), LARGURA_MAX);
  const estreito = l < 420;
  const r = Math.round(Math.min(Math.max(l * 0.17, 48), 76));
  const xRotulo = r + (estreito ? 24 : 34);
  const maxNome = Math.min(Math.max(Math.floor((l / 2 - xRotulo - 6) / (estreito ? PX_POR_LETRA_ESTREITO : PX_POR_LETRA)), 8), 22);
  return { largura: l, cx: l / 2, cy: ALTURA / 2, r, rInterno: Math.round(r * 0.62), cotovelo: r + 12, xRotulo, maxNome, estreito, soPct: l < 340 };
}

/** Largura do elemento, atualizada quando muda (começa no máximo, antes da primeira medida). */
function useLargura() {
  const [largura, setLargura] = useState(LARGURA_MAX);
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const observador = new ResizeObserver(([e]) => setLargura(Math.round(e.contentRect.width)));
    observador.observe(el);
    return () => observador.disconnect();
  }, []);
  return [ref, largura] as const;
}

/**
 * Fatias que somam menos que isso (em % arredondada, a mesma mostrada) não ganham rótulo no
 * gráfico; vão para a lista "Também" embaixo.
 */
const LIMIAR_ROTULO = 5;
const temRotulo = (fracao: number) => Math.round(fracao * 100) >= LIMIAR_ROTULO;

/** Ordem fixa da paleta categórica; "Outras" (resto agrupado) é neutro. */
const CORES = ['var(--color-serie-1)', 'var(--color-serie-2)', 'var(--color-serie-3)', 'var(--color-serie-4)', 'var(--color-serie-5)', 'var(--color-serie-6)'];
const corDa = (parte: Linha, i: number) => (parte.nome === OUTRAS ? 'var(--color-serie-outros)' : CORES[i % CORES.length]);

const pctTexto = (fracao: number) => (fracao > 0 && fracao < 0.01 ? '<1%' : `${Math.round(fracao * 100)}%`);
const encurtar = (nome: string, max: number) => (nome.length > max ? `${nome.slice(0, max - 1)}…` : nome);
const semCentavos = (v: number) => formatarBRL(v).replace(/,\d{2}$/, '');

/** Ponto a `raio` do centro no ângulo `a` (radianos; 0 = topo, sentido horário). */
const ponto = (g: Geometria, a: number, raio: number) => ({ x: g.cx + raio * Math.sin(a), y: g.cy - raio * Math.cos(a) });

function caminhoFatia(g: Geometria, inicio: number, fim: number): string {
  const grande = fim - inicio > Math.PI ? 1 : 0;
  const a = ponto(g, inicio, g.r);
  const b = ponto(g, fim, g.r);
  const c = ponto(g, fim, g.rInterno);
  const d = ponto(g, inicio, g.rInterno);
  return `M${a.x} ${a.y} A${g.r} ${g.r} 0 ${grande} 1 ${b.x} ${b.y} L${c.x} ${c.y} A${g.rInterno} ${g.rInterno} 0 ${grande} 0 ${d.x} ${d.y} Z`;
}

type Fatia = { parte: Linha; indice: number; fracao: number; inicio: number; fim: number; cor: string };

/** Ângulo inicial e final de cada parte, a partir do topo, em sentido horário. */
function montarFatias(partes: Linha[], total: number): Fatia[] {
  const fatias: Fatia[] = [];
  let acumulado = 0;
  for (const [i, p] of partes.entries()) {
    const fracao = p.valor / total;
    fatias.push({ parte: p, indice: i, fracao, inicio: acumulado * 2 * Math.PI, fim: (acumulado + fracao) * 2 * Math.PI, cor: corDa(p, i) });
    acumulado += fracao;
  }
  return fatias;
}

type Rotulo = { indice: number; lado: 1 | -1; borda: { x: number; y: number }; cotovelo: { x: number; y: number }; y: number };

/** Empurra os rótulos de um lado para não se sobreporem, mantendo-os dentro da altura do gráfico. */
function espalhar(rotulos: Rotulo[]) {
  rotulos.sort((a, b) => a.y - b.y);
  for (let i = 1; i < rotulos.length; i++) rotulos[i].y = Math.max(rotulos[i].y, rotulos[i - 1].y + ESPACO_ROTULO);
  const limite = ALTURA - 18;
  for (let i = rotulos.length - 1; i >= 0; i--) {
    const teto = i === rotulos.length - 1 ? limite : rotulos[i + 1].y - ESPACO_ROTULO;
    rotulos[i].y = Math.max(Math.min(rotulos[i].y, teto), 16);
  }
}

/**
 * Rosca de partes de um total (até 6 + "Outras"), com o total no centro. Fatias de 5% ou mais têm
 * nome, valor e % para fora, ligados por uma linha-guia; as menores vão para a lista "Também".
 * Passar o ponteiro destaca a fatia e mostra os dados dela no centro; clicar chama `aoClicar`.
 */
export default function Rosca({
  id,
  titulo,
  partes,
  total,
  vazio,
  aoClicar,
}: {
  id: string;
  titulo: string;
  partes: Linha[];
  total: number;
  vazio: string;
  aoClicar?: (nome: string) => void;
}) {
  const [ativa, setAtiva] = useState<number | null>(null);
  const [refLargura, largura] = useLargura();
  const g = geometria(largura);
  const validas = partes.filter((p) => p.valor > 0);

  if (total <= 0 || validas.length === 0) {
    return (
      <section aria-labelledby={id} className="min-w-0">
        <h2 id={id} className="text-[15px] font-semibold">{titulo}</h2>
        <p className="mt-3 text-[14px] text-texto-3">{vazio}</p>
      </section>
    );
  }

  const fatias = montarFatias(validas, total);

  const rotulos: Rotulo[] = fatias
    .filter((f) => temRotulo(f.fracao))
    .map((f) => {
      const meio = (f.inicio + f.fim) / 2;
      const cotovelo = ponto(g, meio, g.cotovelo);
      return { indice: f.indice, lado: Math.sin(meio) >= 0 ? 1 : -1, borda: ponto(g, meio, g.r + 2), cotovelo, y: cotovelo.y };
    });
  espalhar(rotulos.filter((r) => r.lado === 1));
  espalhar(rotulos.filter((r) => r.lado === -1));
  const pequenas = fatias.filter((f) => !temRotulo(f.fracao));

  const clicavel = (p: Linha) => !!aoClicar && p.nome !== OUTRAS;
  const destaque = ativa === null ? null : fatias[ativa];

  return (
    <section aria-labelledby={id} className="min-w-0">
      <h2 id={id} className="text-[15px] font-semibold">{titulo}</h2>

      {/* min-w-0 (aqui e na seção): sem isso, o SVG largo esticaria a coluna da grade e a medida nunca diminuiria. */}
      <div ref={refLargura} className="mt-2 w-full min-w-0 overflow-hidden" style={{ maxWidth: LARGURA_MAX }}>
      <svg
        width={g.largura}
        height={ALTURA}
        viewBox={`0 0 ${g.largura} ${ALTURA}`}
        className="block overflow-visible"
        aria-hidden
        onPointerLeave={() => setAtiva(null)}
      >
        {fatias.length === 1 ? (
          <circle
            cx={g.cx}
            cy={g.cy}
            r={(g.r + g.rInterno) / 2}
            fill="none"
            stroke={fatias[0].cor}
            strokeWidth={g.r - g.rInterno}
            className={clicavel(fatias[0].parte) ? 'cursor-pointer' : ''}
            onPointerEnter={() => setAtiva(0)}
            onClick={() => clicavel(fatias[0].parte) && aoClicar!(fatias[0].parte.nome)}
          />
        ) : (
          fatias.map((f) => (
            <path
              key={f.parte.nome}
              d={caminhoFatia(g, f.inicio, f.fim)}
              fill={f.cor}
              // Borda da cor da superfície: o espaço de 2px entre fatias vizinhas.
              stroke="var(--color-superficie)"
              strokeWidth={2}
              strokeLinejoin="round"
              opacity={ativa === null || ativa === f.indice ? 1 : 0.35}
              className={`transition-opacity ${clicavel(f.parte) ? 'cursor-pointer' : ''}`}
              onPointerEnter={() => setAtiva(f.indice)}
              onClick={() => clicavel(f.parte) && aoClicar!(f.parte.nome)}
            />
          ))
        )}

        {/* Centro: o total, ou a fatia sob o ponteiro. */}
        {destaque ? (
          <>
            <text x={g.cx} y={g.cy - 8} textAnchor="middle" className="fill-texto text-[12px] font-semibold">{encurtar(destaque.parte.nome, g.estreito ? 9 : 12)}</text>
            <text x={g.cx} y={g.cy + 8} textAnchor="middle" className="fill-texto text-[12px] tabular-nums">{semCentavos(destaque.parte.valor)}</text>
            <text x={g.cx} y={g.cy + 22} textAnchor="middle" className="fill-texto-3 text-[11px] tabular-nums">{pctTexto(destaque.fracao)}</text>
          </>
        ) : (
          <>
            <text x={g.cx} y={g.cy + 2} textAnchor="middle" className={`fill-texto font-semibold tabular-nums ${g.estreito ? 'text-[12px]' : 'text-[14px]'}`}>{semCentavos(total)}</text>
            <text x={g.cx} y={g.cy + 17} textAnchor="middle" className="fill-texto-3 text-[11px]">total</text>
          </>
        )}

        {rotulos.map((r) => {
          const f = fatias[r.indice];
          const xFim = g.cx + r.lado * g.xRotulo;
          const xTexto = xFim + r.lado * 5;
          const ancora = r.lado === 1 ? 'start' : 'end';
          return (
            <g
              key={f.parte.nome}
              opacity={ativa === null || ativa === f.indice ? 1 : 0.35}
              className={`transition-opacity ${clicavel(f.parte) ? 'cursor-pointer' : ''}`}
              onPointerEnter={() => setAtiva(f.indice)}
              onClick={() => clicavel(f.parte) && aoClicar!(f.parte.nome)}
            >
              <polyline
                points={`${r.borda.x},${r.borda.y} ${r.cotovelo.x},${r.cotovelo.y} ${xFim},${r.y}`}
                fill="none"
                stroke="var(--color-texto-3)"
                strokeWidth={1}
              />
              <circle cx={r.borda.x} cy={r.borda.y} r={2} fill="var(--color-texto-3)" />
              <text x={xTexto} y={r.y - 2} textAnchor={ancora} className="fill-texto text-[12px] font-medium">
                {encurtar(f.parte.nome, g.maxNome)}
                <title>{f.parte.nome}</title>
              </text>
              <text x={xTexto} y={r.y + 12} textAnchor={ancora} className="fill-texto-3 text-[11px] tabular-nums">
                {g.soPct ? pctTexto(f.fracao) : `${g.estreito ? semCentavos(f.parte.valor) : formatarBRL(f.parte.valor)} · ${pctTexto(f.fracao)}`}
              </text>
            </g>
          );
        })}
      </svg>
      </div>

      {pequenas.length > 0 && (
        <p className="mt-1 flex flex-wrap items-center gap-x-3 gap-y-1 text-[13px] text-texto-3" aria-hidden>
          <span>Também:</span>
          {pequenas.map((f) => (
            <span key={f.parte.nome} className="inline-flex items-center gap-1.5">
              <span className="h-2.5 w-2.5 rounded-sm" style={{ background: f.cor }} />
              <span className="text-texto-2">{f.parte.nome}</span>
              <span className="tabular-nums">{formatarBRL(f.parte.valor)} ({pctTexto(f.fracao)})</span>
            </span>
          ))}
        </p>
      )}

      {/* Para leitores de tela: todas as partes, em texto. */}
      <ul className="sr-only">
        {fatias.map((f) => (
          <li key={f.parte.nome}>{f.parte.nome}: {formatarBRL(f.parte.valor)}, {pctTexto(f.fracao)} do total de {formatarBRL(total)}</li>
        ))}
      </ul>
    </section>
  );
}
