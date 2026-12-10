"use client";

// Peças do painel usadas pela visão geral (/) e pelas análises completas (/analises).

import { useMemo } from 'react';
import Link from 'next/link';
import { formatarBRL, formatarData, paraNumero } from '../../lib/moeda';
import { valorLiquido } from '../../lib/desconto';
import { rotuloComparacao, rotuloPeriodo, semData, type Periodo } from '../../lib/periodo';
import { podeRegistrarNo, useContexto } from '../../lib/contexto-cliente';
import type { DadosPainel } from '../../lib/painel';
import type { SaldoConta, Transacao } from '../../types';
import Estrutura from '../Estrutura';
import Aviso from '../Aviso';
import { LinkBotao } from '../Botao';
import { formatarSaldo } from '../SaldosContas';
import SeletorPeriodo from './SeletorPeriodo';
import Detalhe from './Detalhe';

/** Tela do painel enquanto não há o que mostrar: carregando, erro ou conta sem registros (ver `semConteudo`). */
export function EstadoPainel({ dados }: { dados: DadosPainel }) {
  const podeRegistrar = podeRegistrarNo(useContexto());

  if (dados.carregando) {
    return (
      <Estrutura>
        <p className="text-texto-3">Carregando…</p>
      </Estrutura>
    );
  }

  if (dados.erro) {
    return (
      <Estrutura>
        <Aviso tipo="erro">{dados.erro}</Aviso>
      </Estrutura>
    );
  }

  // Conta nova: em vez de "R$ 0,00", uma única ação clara.
  return (
    <Estrutura>
      <div className="max-w-md py-10 md:py-16">
        <h1 className="text-[24px] font-semibold tracking-tight">Nenhuma compra registrada ainda</h1>
        {podeRegistrar ? (
          <>
            <p className="mt-2 text-texto-2">
              Escaneie o QR Code de uma nota fiscal (NFC-e) e o FinScan lê os itens para você.
            </p>
            <LinkBotao href="/nova-transacao" className="mt-6 min-h-12 px-6">Registrar primeira compra</LinkBotao>
            <p className="mt-4 text-[15px] text-texto-2">
              Ou comece pelo que você recebe:{' '}
              <Link href="/nova-entrada" className="font-medium text-acao underline underline-offset-2">registrar uma entrada</Link>
            </p>
          </>
        ) : (
          <p className="mt-2 text-texto-2">Ainda não há compras aqui.</p>
        )}
      </div>
    </Estrutura>
  );
}

/** O painel ainda não tem o que mostrar (carregando, erro ou nenhum registro)? */
export const semConteudo = (dados: DadosPainel) => dados.carregando || !!dados.erro || dados.transacoes.length === 0;

/** "Gastos em [novembro de 2026 ▾]", o total do período e a comparação com o anterior. */
export function CabecalhoPeriodo({
  periodo,
  meses,
  aoMudar,
  total,
  totalAnterior,
}: {
  periodo: Periodo;
  meses: string[];
  aoMudar: (p: Periodo) => void;
  total: number;
  totalAnterior: number;
}) {
  return (
    <>
      <SeletorPeriodo periodo={periodo} meses={meses} aoMudar={aoMudar} />
      <p className="mt-1 text-[36px] md:text-[48px] font-semibold tracking-tight leading-tight">{formatarBRL(total)}</p>
      {/* Registros sem data não têm período anterior para comparar. */}
      {!semData(periodo) && <Variacao atual={total} anterior={totalAnterior} comparacao={rotuloComparacao(periodo)} />}
    </>
  );
}

/** "↑ 12% (R$ 120,00 a mais) que em outubro". Neutro: gastar mais não é bom nem ruim por si só. */
function Variacao({ atual, anterior, comparacao }: { atual: number; anterior: number; comparacao: string }) {
  if (anterior <= 0) {
    return <p className="text-[14px] text-texto-3">Sem compras {comparacao} para comparar.</p>;
  }
  const diferenca = atual - anterior;
  const pct = Math.round((Math.abs(diferenca) / anterior) * 100);
  if (Math.abs(diferenca) < 0.005) {
    return <p className="text-[14px] text-texto-2">Igual ao gasto {comparacao}.</p>;
  }
  const subiu = diferenca > 0;
  return (
    <p className="text-[14px] text-texto-2">
      <span aria-hidden>{subiu ? '↑' : '↓'} </span>
      <span className="font-medium">{pct}%</span> ({formatarBRL(Math.abs(diferenca))} a {subiu ? 'mais' : 'menos'}) que {comparacao}
    </p>
  );
}

/** Avisos do que falta fazer: itens sem categoria e compras sem conta. */
export function AvisosPendencias({ pendentes, semFonte }: { pendentes: number; semFonte: number }) {
  return (
    <>
      {pendentes > 0 && (
        <Aviso tipo="alerta" className="mt-6 flex flex-wrap items-center justify-between gap-x-4 gap-y-1">
          <span>
            {pendentes} {pendentes === 1 ? 'nota tem' : 'notas têm'} itens sem categoria.
          </span>
          <Link href="/categorizar" className="font-semibold underline underline-offset-2">Categorizar agora</Link>
        </Aviso>
      )}

      {semFonte > 0 && (
        <Aviso tipo="alerta" className={`${pendentes > 0 ? 'mt-3' : 'mt-6'} flex flex-wrap items-center justify-between gap-x-4 gap-y-1`}>
          <span>
            {semFonte} {semFonte === 1 ? 'compra está' : 'compras estão'} sem conta.
          </span>
          <Link href="/historico?semFonte=1" className="font-semibold underline underline-offset-2">Definir agora</Link>
        </Aviso>
      )}
    </>
  );
}

/**
 * Saldo atual das contas; aparece quando alguma tem saldo informado. O total
 * soma só essas, já que as demais mostram apenas as movimentações registradas.
 */
export function SaldoContas({ saldos }: { saldos: SaldoConta[] }) {
  const informados = saldos.filter((s) => s.saldoInformado);
  const total = informados.reduce((soma, s) => soma + paraNumero(s.saldo), 0);
  return (
    <section aria-labelledby="titulo-saldo-contas" className="mt-6 rounded-lg border border-linha bg-superficie p-4 md:max-w-3xl">
      <div className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1">
        <h2 id="titulo-saldo-contas" className="text-[15px] font-semibold">Saldo das contas</h2>
        <p className={`valor text-[18px] md:text-[20px] font-semibold ${total < 0 ? 'text-erro' : ''}`}>{formatarSaldo(total)}</p>
      </div>
      <ul className="mt-2 grid sm:grid-cols-2 gap-x-6">
        {informados.map((s) => (
          <li key={s.nome} className="py-1.5 flex items-baseline justify-between gap-3 text-[14px]">
            <Link href={`/historico?conta=${encodeURIComponent(s.nome)}`} className="truncate text-texto-2 hover:text-acao hover:underline underline-offset-2">
              {s.nome}
            </Link>
            <span className={`valor ${paraNumero(s.saldo) < 0 ? 'text-erro' : ''}`}>{formatarSaldo(s.saldo)}</span>
          </li>
        ))}
      </ul>
      <p className="mt-2 flex flex-wrap gap-x-4 gap-y-1 text-[14px]">
        {saldos.length >= 2 && (
          <Link href="/nova-transferencia" className="font-medium text-acao hover:underline underline-offset-2">Transferir entre contas</Link>
        )}
        <Link href="/agentes" className="font-medium text-acao hover:underline underline-offset-2">Ajustar saldos</Link>
      </p>
    </section>
  );
}

/** Entradas, saídas e saldo do período; só aparece para quem já registrou alguma entrada. */
export function Balanco({ entradas, saidas }: { entradas: number; saidas: number }) {
  const saldo = entradas - saidas;
  const pctGasto = entradas > 0 ? Math.round((saidas / entradas) * 100) : null;
  return (
    <section aria-labelledby="titulo-balanco" className="mt-6 rounded-lg border border-linha bg-superficie p-4 md:max-w-3xl">
      <h2 id="titulo-balanco" className="text-[15px] font-semibold">Balanço do período</h2>
      <dl className="mt-3 grid grid-cols-1 min-[420px]:grid-cols-3 gap-x-6 gap-y-2">
        <div>
          <dt className="text-[13px] text-texto-3">Entradas</dt>
          <dd className="text-[17px] sm:text-[18px] md:text-[20px] font-semibold tabular-nums text-sucesso">{formatarBRL(entradas)}</dd>
        </div>
        <div>
          <dt className="text-[13px] text-texto-3">Saídas</dt>
          <dd className="text-[17px] sm:text-[18px] md:text-[20px] font-semibold tabular-nums">{formatarBRL(saidas)}</dd>
        </div>
        <div>
          <dt className="text-[13px] text-texto-3">Saldo</dt>
          <dd className={`text-[17px] sm:text-[18px] md:text-[20px] font-semibold tabular-nums ${saldo < 0 ? 'text-erro' : 'text-sucesso'}`}>
            {saldo < 0 ? '−' : ''}{formatarBRL(Math.abs(saldo))}
          </dd>
        </div>
      </dl>
      <p className="mt-3 text-[14px] text-texto-2">
        {pctGasto === null
          ? 'Nenhuma entrada registrada neste período.'
          : saldo < 0
            ? `Você gastou ${formatarBRL(-saldo)} a mais do que entrou (${pctGasto}% das entradas).`
            : `Você gastou ${pctGasto}% do que entrou.`}
      </p>
    </section>
  );
}

/** Itens de uma categoria no período (ao clicar na rosca ou no ranking de categorias). */
export function DetalheCategoria({
  categoria,
  compras,
  periodo,
  aoFechar,
}: {
  categoria: string;
  compras: Transacao[];
  periodo: Periodo;
  aoFechar: () => void;
}) {
  const itens = useMemo(
    () =>
      compras
        .flatMap((t) =>
          (t.items ?? [])
            .filter((i) => i.categoria === categoria)
            .map((i) => ({ chave: `${t.id}-${i.id}`, descricao: i.descricao, valor: valorLiquido(i), data: t.dataEmissao, estabelecimento: t.estabelecimento })),
        )
        .sort((a, b) => b.valor - a.valor),
    [compras, categoria],
  );
  const total = itens.reduce((s, i) => s + i.valor, 0);

  return (
    <Detalhe
      titulo={categoria}
      subtitulo={`${rotuloPeriodo(periodo)} · ${formatarBRL(total)}`}
      linhas={itens.map((item) => ({
        chave: item.chave,
        titulo: item.descricao,
        subtitulo: `${item.estabelecimento} · ${formatarData(item.data)}`,
        valor: item.valor,
      }))}
      aoFechar={aoFechar}
    />
  );
}
