"use client";

import { Suspense, useMemo } from 'react';
import Link from 'next/link';
import { formatarBRL, formatarData, paraNumero } from '../lib/moeda';
import { consultaDoPeriodo } from '../lib/periodo';
import { composicaoPorCategoria, ordenarPorMomento, SEM_ESTABELECIMENTO } from '../lib/analises';
import { useDadosPainel, useEscolhaDoPeriodo, usePeriodoDaUrl, useResumoPeriodo } from '../lib/painel';
import { podeRegistrarNo, useContexto } from '../lib/contexto-cliente';
import type { Transacao } from '../types';
import Estrutura from '../components/Estrutura';
import { LinkBotao } from '../components/Botao';
import Rosca from '../components/painel/Rosca';
import {
  AvisosPendencias,
  Balanco,
  CabecalhoPeriodo,
  DetalheCategoria,
  EstadoPainel,
  SaldoContas,
  semConteudo,
} from '../components/painel/Resumo';

const ULTIMAS_COMPRAS = 5;

// useSearchParams (período na URL) exige um limite de Suspense para a rota continuar pré-renderizada.
export default function Inicio() {
  return (
    <Suspense
      fallback={
        <Estrutura>
          <p className="text-texto-3">Carregando…</p>
        </Estrutura>
      }
    >
      <VisaoGeral />
    </Suspense>
  );
}

/**
 * Visão geral: só o que responde "como estou neste período?" (total, balanço, saldos, pendências,
 * para onde foi o dinheiro e as últimas compras). O resto fica em /analises, no mesmo período.
 */
function VisaoGeral() {
  const dados = useDadosPainel();
  const { saidas, entradas, saldos, mesesDisponiveis, pendentes, semFonte } = dados;
  const [periodo, mudarPeriodo] = usePeriodoDaUrl(dados, '/');
  const [categoriaDetalhe, setCategoriaDetalhe] = useEscolhaDoPeriodo<string>(periodo);
  const podeRegistrar = podeRegistrarNo(useContexto());

  const { doPeriodo, totalAnterior, resumo, resumoEntradas } = useResumoPeriodo(dados, periodo);
  const composicao = useMemo(() => composicaoPorCategoria(resumo.categorias, resumo.semCategoria, 6), [resumo]);
  const ultimas = useMemo(() => ordenarPorMomento(saidas).slice(0, ULTIMAS_COMPRAS), [saidas]);

  if (semConteudo(dados) || !periodo) return <EstadoPainel dados={dados} />;

  return (
    <Estrutura pendentes={pendentes}>
      <section aria-labelledby="titulo-periodo">
        <CabecalhoPeriodo
          periodo={periodo}
          meses={mesesDisponiveis}
          aoMudar={mudarPeriodo}
          total={resumo.total}
          totalAnterior={totalAnterior}
        />

        {saldos.some((s) => s.saldoInformado) && <SaldoContas saldos={saldos} />}

        {entradas.length > 0 ? (
          <Balanco entradas={resumoEntradas.total} saidas={resumo.total} />
        ) : (
          podeRegistrar && (
            <p className="mt-6 text-[14px] text-texto-3">
              Quer ver quanto sobra no fim do mês?{' '}
              <Link href="/nova-entrada" className="font-medium text-acao underline underline-offset-2">Registre suas entradas</Link>{' '}
              (salário, freelas, reembolsos…).
            </p>
          )
        )}
      </section>

      <AvisosPendencias pendentes={pendentes} semFonte={semFonte} />

      <div className="mt-10 grid gap-10 lg:grid-cols-2 lg:gap-x-12">
        <Rosca
          id="titulo-composicao"
          titulo="Para onde foi o dinheiro"
          partes={composicao}
          total={resumo.total}
          vazio="Nenhuma compra neste período."
          aoClicar={setCategoriaDetalhe}
        />
        <UltimasCompras compras={ultimas} />
      </div>

      <LinkBotao href={`/analises?${consultaDoPeriodo(periodo)}`} variante="secundario" className="mt-10 w-full sm:w-auto">
        Ver análises completas <span aria-hidden>→</span>
      </LinkBotao>

      {categoriaDetalhe && (
        <DetalheCategoria categoria={categoriaDetalhe} compras={doPeriodo} periodo={periodo} aoFechar={() => setCategoriaDetalhe(null)} />
      )}
    </Estrutura>
  );
}

/** As compras mais recentes (de qualquer período), com link para o histórico. */
function UltimasCompras({ compras }: { compras: Transacao[] }) {
  return (
    <section aria-labelledby="titulo-ultimas" className="min-w-0">
      <h2 id="titulo-ultimas" className="text-[15px] font-semibold">Últimas compras</h2>
      {compras.length === 0 && <p className="mt-3 text-[14px] text-texto-3">Nenhuma compra registrada ainda.</p>}
      <ul className="mt-3 divide-y divide-linha">
        {compras.map((t) => (
          <li key={t.id} className="py-2.5 flex items-baseline justify-between gap-3">
            <div className="min-w-0">
              <p className="truncate text-[15px]">{t.estabelecimento || SEM_ESTABELECIMENTO}</p>
              <p className="truncate text-[13px] text-texto-3">
                {[formatarData(t.dataEmissao), t.horaEmissao, t.agenteOrigem || 'sem conta'].filter(Boolean).join(' · ')}
              </p>
            </div>
            <span className="valor shrink-0 text-[15px] font-medium tabular-nums">{formatarBRL(paraNumero(t.valorTotal))}</span>
          </li>
        ))}
      </ul>
      <Link href="/historico" className="mt-2 inline-flex min-h-11 items-center text-[15px] font-medium text-acao hover:underline underline-offset-2">
        Ver todas as compras
      </Link>
    </section>
  );
}
