"use client";

import { Suspense, useEffect, useMemo, useState } from 'react';
import { buscarApi } from '../../lib/cliente';
import Link from 'next/link';
import { deslocarMes, formatarBRL, formatarData, mesDaTransacao, paraNumero } from '../../lib/moeda';
import { consultaDoPeriodo, diasDecorridos, mesFinal } from '../../lib/periodo';
import {
  agruparProdutos,
  composicaoPorCategoria,
  entradasSaidasPorMes,
  gastoPorDia,
  maioresCompras,
  porDiaDaSemana,
  porFaixaDeHorario,
  produtosMaiorGasto,
  produtosRecorrentes,
  SEM_ESTABELECIMENTO,
  variacoesDePreco,
} from '../../lib/analises';
import { useDadosPainel, useEscolhaDoPeriodo, usePeriodoDaUrl, useResumoPeriodo } from '../../lib/painel';
import Estrutura from '../../components/Estrutura';
import EvolucaoMensal, { type PontoMes } from '../../components/painel/EvolucaoMensal';
import RankingBarras from '../../components/painel/RankingBarras';
import VariacaoPrecos from '../../components/painel/VariacaoPrecos';
import QuandoGasta from '../../components/painel/QuandoGasta';
import Rosca from '../../components/painel/Rosca';
import EntradasSaidasMensal from '../../components/painel/EntradasSaidasMensal';
import CalendarioGastos from '../../components/painel/CalendarioGastos';
import Detalhe from '../../components/painel/Detalhe';
import { CabecalhoPeriodo, DetalheCategoria, EstadoPainel, semConteudo } from '../../components/painel/Resumo';

const MAX_ESTABELECIMENTOS = 5;
const MAX_PRODUTOS = 5;
const MESES_EVOLUCAO = 6;

const quantidade = new Intl.NumberFormat('pt-BR', { maximumFractionDigits: 3 });
const plural = (n: number, um: string, varios: string) => `${n} ${n === 1 ? um : varios}`;
/** 2.5 + "KG" → "2,5 kg". */
const formatarQtd = (qtd: number, un: string) => `${quantidade.format(qtd)}${un ? ` ${un.toLowerCase()}` : ''}`;

const SECOES = [
  { id: 'evolucao', rotulo: 'Evolução' },
  { id: 'categorias', rotulo: 'Categorias e lojas' },
  { id: 'produtos', rotulo: 'Produtos' },
  { id: 'quando', rotulo: 'Quando' },
];
// Desconta o cabeçalho fixo ao pular para uma seção.
const classeSecao = 'scroll-mt-24';

// useSearchParams exige um limite de Suspense para a rota continuar pré-renderizada.
export default function Analises() {
  return (
    <Suspense
      fallback={
        <Estrutura>
          <p className="text-texto-3">Carregando…</p>
        </Estrutura>
      }
    >
      <ConteudoAnalises />
    </Suspense>
  );
}

/** Análises completas do período (o mesmo da visão geral: os dois vêm da URL, ver `usePeriodoDaUrl`). */
function ConteudoAnalises() {
  const dados = useDadosPainel();
  const { transacoes, saidas, entradas, mesesDisponiveis, pendentes } = dados;
  const [periodo, mudarPeriodo] = usePeriodoDaUrl(dados, '/analises');

  const [categoriaDetalhe, setCategoriaDetalhe] = useEscolhaDoPeriodo<string>(periodo);
  // Dia do calendário aberto ("AAAA-MM-DD").
  const [diaDetalhe, setDiaDetalhe] = useEscolhaDoPeriodo<string>(periodo);

  const { doPeriodo, totalAnterior, resumo, resumoEntradas } = useResumoPeriodo(dados, periodo);
  const { total: totalPeriodo, compras: qtdCompras, categorias, semCategoria, fontes, estabelecimentos, maiorCompra } = resumo;

  // Total e nº de compras de cada mês (para a evolução).
  const resumoPorMes = useMemo(() => {
    const porMes = new Map<string, { total: number; compras: number }>();
    for (const t of saidas) {
      const mes = mesDaTransacao(t);
      const r = porMes.get(mes) ?? { total: 0, compras: 0 };
      r.total += paraNumero(t.valorTotal);
      r.compras++;
      porMes.set(mes, r);
    }
    return porMes;
  }, [saidas]);

  // Meses corridos terminando no mês do período (meses sem compra entram com zero).
  const ultimoMes = periodo ? mesFinal(periodo) : '';
  const evolucao: PontoMes[] = ultimoMes
    ? Array.from({ length: MESES_EVOLUCAO }, (_, i) => deslocarMes(ultimoMes, i - (MESES_EVOLUCAO - 1))).map((mes) => ({
        mes,
        ...(resumoPorMes.get(mes) ?? { total: 0, compras: 0 }),
      }))
    : [];
  const mesesEvolucao = evolucao.map((p) => p.mes).join(',');
  const entradasSaidas = useMemo(
    () => entradasSaidasPorMes(transacoes, mesesEvolucao ? mesesEvolucao.split(',') : []),
    [transacoes, mesesEvolucao],
  );

  const produtos = useMemo(() => agruparProdutos(doPeriodo), [doPeriodo]);
  const recorrentes = useMemo(() => produtosRecorrentes(produtos, MAX_PRODUTOS), [produtos]);
  const maiorGasto = useMemo(() => produtosMaiorGasto(produtos, MAX_PRODUTOS), [produtos]);
  const variacoes = useMemo(() => variacoesDePreco(produtos, MAX_PRODUTOS), [produtos]);
  const maioresDoPeriodo = useMemo(() => maioresCompras(doPeriodo, MAX_PRODUTOS), [doPeriodo]);
  const frequentados = useMemo(
    () => [...estabelecimentos].sort((a, b) => b.compras - a.compras || b.valor - a.valor).slice(0, MAX_ESTABELECIMENTOS),
    [estabelecimentos],
  );
  // Categorias cadastradas (ordem alfabética da API): as sem gasto no período vão no fim do ranking.
  const [cadastradas, setCadastradas] = useState<string[]>([]);
  useEffect(() => {
    buscarApi('/api/categorias')
      .then((res) => res.json())
      .then((data) => data.sucesso && setCadastradas(data.categorias))
      .catch(() => {});
  }, []);
  const linhasCategorias = useMemo(() => {
    const comGasto = new Set(categorias.map((c) => c.nome));
    return [
      ...categorias.map((c) => ({ ...c, aoClicar: () => setCategoriaDetalhe(c.nome) })),
      ...cadastradas.filter((nome) => !comGasto.has(nome)).map((nome) => ({ nome, valor: 0 })),
    ];
  }, [categorias, cadastradas, setCategoriaDetalhe]);
  const dias = useMemo(() => porDiaDaSemana(doPeriodo), [doPeriodo]);
  const horarios = useMemo(() => porFaixaDeHorario(doPeriodo), [doPeriodo]);
  const diasNoPeriodo = periodo ? diasDecorridos(periodo) : 0;

  const composicaoEntradas = useMemo(
    () => composicaoPorCategoria(resumoEntradas.categorias, resumoEntradas.semCategoria, 6),
    [resumoEntradas],
  );
  // O calendário só faz sentido para um mês.
  const calendario = useMemo(() => (periodo?.tipo === 'mes' && periodo.mes ? gastoPorDia(doPeriodo, periodo.mes) : null), [periodo, doPeriodo]);
  const comprasDoDia = (diaDetalhe && calendario?.dias.get(diaDetalhe)?.compras) || [];

  if (semConteudo(dados) || !periodo) return <EstadoPainel dados={dados} />;

  const temEntradas = entradas.length > 0;
  const mesSelecionado = periodo.tipo === 'mes' ? periodo.mes : '';
  const selecionarMes = (mes: string) => mudarPeriodo({ tipo: 'mes', mes });

  return (
    <Estrutura pendentes={pendentes}>
      <Link
        href={`/?${consultaDoPeriodo(periodo)}`}
        className="mb-3 inline-flex min-h-11 items-center text-[14px] font-medium text-acao hover:underline underline-offset-2"
      >
        <span aria-hidden>←&nbsp;</span>Visão geral
      </Link>

      <section aria-labelledby="titulo-periodo">
        <CabecalhoPeriodo
          periodo={periodo}
          meses={mesesDisponiveis}
          aoMudar={mudarPeriodo}
          total={totalPeriodo}
          totalAnterior={totalAnterior}
        />

        <dl className="mt-6 grid grid-cols-2 sm:grid-cols-4 gap-x-6 gap-y-4 md:max-w-3xl">
          <div>
            <dt className="text-[13px] text-texto-3">Compras</dt>
            <dd className="text-[20px] font-semibold">{qtdCompras}</dd>
          </div>
          <div>
            <dt className="text-[13px] text-texto-3">Gasto médio por compra</dt>
            <dd className="text-[20px] font-semibold">{formatarBRL(qtdCompras ? totalPeriodo / qtdCompras : 0)}</dd>
          </div>
          <div>
            <dt className="text-[13px] text-texto-3">Média por dia</dt>
            <dd className="text-[20px] font-semibold">{diasNoPeriodo > 0 ? formatarBRL(totalPeriodo / diasNoPeriodo) : '—'}</dd>
            {diasNoPeriodo > 0 && <dd className="text-[13px] text-texto-3">{plural(diasNoPeriodo, 'dia', 'dias')}</dd>}
          </div>
          {maiorCompra && (
            <div className="min-w-0">
              <dt className="text-[13px] text-texto-3">Maior compra</dt>
              <dd className="text-[20px] font-semibold">{formatarBRL(maiorCompra.valorTotal)}</dd>
              <dd className="truncate text-[13px] text-texto-3">
                {maiorCompra.estabelecimento || SEM_ESTABELECIMENTO} · {formatarData(maiorCompra.dataEmissao)}
              </dd>
            </div>
          )}
        </dl>
      </section>

      <nav aria-label="Seções" className="mt-8 -mx-4 px-4 flex gap-2 overflow-x-auto [scrollbar-width:none] md:mx-0 md:px-0">
        {SECOES.map((s) => (
          <a
            key={s.id}
            href={`#${s.id}`}
            className="shrink-0 inline-flex min-h-10 items-center rounded-full border border-linha-forte bg-superficie px-3.5 text-[14px] text-texto-2 hover:text-texto hover:bg-fundo"
          >
            {s.rotulo}
          </a>
        ))}
      </nav>

      <div id="evolucao" className={`${classeSecao} mt-10 grid gap-10 *:min-w-0 ${temEntradas ? 'lg:grid-cols-2 lg:gap-x-12' : 'md:max-w-2xl'}`}>
        <EvolucaoMensal
          pontos={evolucao}
          selecionado={mesSelecionado}
          podeSelecionar={(mes) => mesesDisponiveis.includes(mes)}
          aoSelecionar={selecionarMes}
        />
        {temEntradas && (
          <EntradasSaidasMensal
            pontos={entradasSaidas}
            selecionado={mesSelecionado}
            podeSelecionar={(mes) => mesesDisponiveis.includes(mes)}
            aoSelecionar={selecionarMes}
          />
        )}
      </div>

      <div id="categorias" className={`${classeSecao} mt-10 grid gap-10 lg:grid-cols-2 lg:gap-x-12 *:min-w-0`}>
        <RankingBarras
          id="titulo-categorias"
          titulo="Por categoria"
          total={totalPeriodo}
          vazio="Nenhum item categorizado neste período."
          // Todas as categorias: as com gasto no período (maior primeiro), depois as cadastradas sem gasto.
          linhas={linhasCategorias}
          rodape={[{ nome: 'Sem categoria', valor: semCategoria }]}
        />

        {temEntradas && (
          <Rosca
            id="titulo-entradas"
            titulo="Entradas por categoria"
            partes={composicaoEntradas}
            total={resumoEntradas.total}
            vazio="Nenhuma entrada neste período."
          />
        )}

        <RankingBarras
          id="titulo-fontes"
          titulo="Por conta"
          total={totalPeriodo}
          vazio="Nenhuma compra neste período."
          linhas={fontes}
        />

        <RankingBarras
          id="titulo-estabelecimentos"
          titulo="Onde você mais gasta"
          total={totalPeriodo}
          vazio="Nenhuma compra neste período."
          linhas={estabelecimentos.slice(0, MAX_ESTABELECIMENTOS).map((e) => ({
            nome: e.nome,
            valor: e.valor,
            detalhe: plural(e.compras, 'compra', 'compras'),
          }))}
        />

        <RankingBarras
          id="titulo-frequentados"
          titulo="Onde você mais compra"
          total={qtdCompras}
          vazio="Nenhuma compra neste período."
          formatar={(n) => plural(n, 'visita', 'visitas')}
          sufixoPct="das compras"
          linhas={frequentados.map((e) => ({ nome: e.nome, valor: e.compras, detalhe: formatarBRL(e.valor) }))}
        />
      </div>

      <h2 id="produtos" className={`${classeSecao} mt-14 text-[20px] font-semibold tracking-tight`}>Produtos</h2>
      <div className="mt-4 grid gap-10 lg:grid-cols-2 lg:gap-x-12 *:min-w-0">
        <RankingBarras
          id="titulo-recorrentes"
          titulo="Mais recorrentes"
          total={qtdCompras}
          vazio="Nenhum produto se repetiu em mais de uma compra neste período."
          formatar={(n) => plural(n, 'compra', 'compras')}
          sufixoPct="das compras"
          linhas={recorrentes.map((p) => ({
            chave: `${p.nome}|${p.un}`,
            nome: p.nome,
            valor: p.compras,
            detalhe: `${formatarQtd(p.quantidade, p.un)} · ${formatarBRL(p.valor)}`,
          }))}
        />

        <RankingBarras
          id="titulo-maior-gasto"
          titulo="Maior gasto por produto"
          total={totalPeriodo}
          vazio="Nenhum item neste período."
          linhas={maiorGasto.map((p) => ({
            chave: `${p.nome}|${p.un}`,
            nome: p.nome,
            valor: p.valor,
            detalhe: `${formatarQtd(p.quantidade, p.un)} · ${plural(p.compras, 'compra', 'compras')}`,
          }))}
        />

        <RankingBarras
          id="titulo-maiores-compras"
          titulo="Maiores compras"
          total={totalPeriodo}
          vazio="Nenhuma compra neste período."
          linhas={maioresDoPeriodo.map((t) => ({
            chave: String(t.id),
            nome: t.estabelecimento || SEM_ESTABELECIMENTO,
            valor: paraNumero(t.valorTotal),
            detalhe: `${formatarData(t.dataEmissao)}${t.items?.length ? ` · ${plural(t.items.length, 'item', 'itens')}` : ''}`,
          }))}
        />

        <VariacaoPrecos variacoes={variacoes} />
      </div>

      <div id="quando" className={`${classeSecao} mt-14 grid gap-10 *:min-w-0 ${calendario ? 'lg:grid-cols-2 lg:gap-x-12' : 'md:max-w-2xl'}`}>
        <QuandoGasta dias={dias} faixas={horarios.faixas} semHorario={horarios.semHorario} total={totalPeriodo} />
        {calendario && periodo.tipo === 'mes' && (
          <CalendarioGastos mes={periodo.mes} dias={calendario.dias} fora={calendario.fora} aoEscolherDia={setDiaDetalhe} />
        )}
      </div>

      <Link href="/historico" className="mt-6 inline-flex min-h-11 items-center text-[15px] font-medium text-acao hover:underline underline-offset-2">
        Ver todas as compras
      </Link>

      {categoriaDetalhe && (
        <DetalheCategoria categoria={categoriaDetalhe} compras={doPeriodo} periodo={periodo} aoFechar={() => setCategoriaDetalhe(null)} />
      )}

      {diaDetalhe && (
        <Detalhe
          titulo={new Date(`${diaDetalhe}T12:00:00`).toLocaleDateString('pt-BR', { weekday: 'long', day: 'numeric', month: 'long' })}
          subtitulo={`${plural(comprasDoDia.length, 'compra', 'compras')} · ${formatarBRL(comprasDoDia.reduce((s, t) => s + paraNumero(t.valorTotal), 0))}`}
          linhas={comprasDoDia.map((t) => ({
            chave: String(t.id),
            titulo: t.estabelecimento || SEM_ESTABELECIMENTO,
            subtitulo: [t.horaEmissao, t.agenteOrigem || 'sem conta'].filter(Boolean).join(' · '),
            valor: paraNumero(t.valorTotal),
          }))}
          aoFechar={() => setDiaDetalhe(null)}
        />
      )}
    </Estrutura>
  );
}
