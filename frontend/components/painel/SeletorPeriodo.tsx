"use client";

import { deslocarMes, nomeMes } from '../../lib/moeda';
import { useState } from 'react';
import { ATALHOS, dataValida, deslocarDia, hoje, periodoDoAtalho, rotuloPeriodo, semData, type Periodo } from '../../lib/periodo';
import { ChevronIcon } from '../icons';

type Props = {
  periodo: Periodo;
  /** Meses com compras (mais recente primeiro). */
  meses: string[];
  aoMudar: (p: Periodo) => void;
};

const PERSONALIZADO = 'personalizado';

function valorDoSelect(p: Periodo): string {
  if (p.tipo === 'mes') return `mes:${p.mes}`;
  return p.atalho === 'personalizado' ? PERSONALIZADO : `atalho:${p.atalho}`;
}

const classeData = 'min-h-10 rounded-lg border border-linha-forte bg-superficie px-2.5 text-[14px] outline-none focus:border-acao';

/**
 * "Gastos em [outubro de 2026 ▾]": um mês (pelo mês de referência), um atalho ("Últimos 30 dias")
 * ou um intervalo personalizado (pela data da compra), com os campos de data embaixo.
 */
export default function SeletorPeriodo({ periodo, meses, aoMudar }: Props) {
  const escolher = (valor: string) => {
    if (valor.startsWith('mes:')) return aoMudar({ tipo: 'mes', mes: valor.slice(4) });
    if (valor.startsWith('atalho:')) return aoMudar(periodoDoAtalho(valor.slice(7) as (typeof ATALHOS)[number]['id']));
    // Personalizado parte do período atual, para o usuário só ajustar as pontas (sem data: dos
    // últimos 30 dias).
    if (semData(periodo)) return aoMudar({ tipo: 'intervalo', inicio: deslocarDia(hoje(), -29), fim: hoje(), atalho: 'personalizado' });
    const [inicio, fim] =
      periodo.tipo === 'mes'
        ? [`${periodo.mes}-01`, deslocarDia(`${deslocarMes(periodo.mes, 1)}-01`, -1)]
        : [periodo.inicio, periodo.fim];
    aoMudar({ tipo: 'intervalo', inicio, fim, atalho: 'personalizado' });
  };


  return (
    <div>
      <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
        <h1 id="titulo-periodo" className="text-[15px] text-texto-2">Gastos em</h1>
        <div className="relative">
          <select
            value={valorDoSelect(periodo)}
            onChange={(e) => escolher(e.target.value)}
            aria-label="Período"
            className="appearance-none bg-transparent pr-6 text-[15px] font-semibold text-texto cursor-pointer outline-none"
          >
            <optgroup label="Mês">
              {meses.map((mes) => (
                <option key={mes} value={`mes:${mes}`}>{nomeMes(mes)}</option>
              ))}
            </optgroup>
            <optgroup label="Período">
              {ATALHOS.map((a) => (
                <option key={a.id} value={`atalho:${a.id}`}>{a.rotulo}</option>
              ))}
              <option value={PERSONALIZADO}>Personalizado…</option>
            </optgroup>
          </select>
          <ChevronIcon className="absolute right-0 top-1/2 -translate-y-1/2 pointer-events-none text-texto-3" />
        </div>
        {periodo.tipo === 'intervalo' && periodo.atalho !== 'personalizado' && (
          <span className="text-[14px] text-texto-3">{rotuloPeriodo(periodo)}</span>
        )}
      </div>

      {periodo.tipo === 'intervalo' && periodo.atalho === 'personalizado' && (
        <CamposIntervalo inicio={periodo.inicio} fim={periodo.fim} aoMudar={aoMudar} />
      )}
      {periodo.tipo === 'intervalo' && (
        <p className="mt-1 text-[13px] text-texto-3">Pela data da compra; o mês de referência vale só na visão por mês.</p>
      )}
    </div>
  );
}

/**
 * Campos "De … até …". Guardam o que está sendo digitado e só avisam a página com uma data completa
 * e plausível: o período vive na URL, e o Chrome dispara a mudança a cada dígito do ano ("0002-11-01"),
 * o que faria a página voltar ao mês padrão no meio da digitação.
 */
function CamposIntervalo({ inicio, fim, aoMudar }: { inicio: string; fim: string; aoMudar: (p: Periodo) => void }) {
  const [rascunho, setRascunho] = useState({ inicio, fim });
  // O período mudou por fora (URL, atalho): o rascunho acompanha.
  const [anterior, setAnterior] = useState({ inicio, fim });
  if (anterior.inicio !== inicio || anterior.fim !== fim) {
    setAnterior({ inicio, fim });
    setRascunho({ inicio, fim });
  }

  const mudar = (campo: 'inicio' | 'fim', valor: string) => {
    const novo = { ...rascunho, [campo]: valor };
    setRascunho(novo);
    if (!dataValida(novo.inicio) || !dataValida(novo.fim)) return;
    // Pontas invertidas: troca em vez de mostrar um período vazio.
    const [de, ate] = novo.inicio > novo.fim ? [novo.fim, novo.inicio] : [novo.inicio, novo.fim];
    aoMudar({ tipo: 'intervalo', inicio: de, fim: ate, atalho: 'personalizado' });
  };

  return (
    <div className="mt-2 flex flex-wrap items-center gap-2 text-[14px] text-texto-2">
      <label className="flex items-center gap-2">
        De
        <input type="date" value={rascunho.inicio} max={hoje()} onChange={(e) => mudar('inicio', e.target.value)} className={classeData} />
      </label>
      <label className="flex items-center gap-2">
        até
        <input type="date" value={rascunho.fim} onChange={(e) => mudar('fim', e.target.value)} className={classeData} />
      </label>
    </div>
  );
}
