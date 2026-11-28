"use client";

import { useState, useEffect, useMemo } from 'react';
import Link from 'next/link';
import { buscarApi } from '../lib/cliente';
import { deslocarMes, formatarBRL, formatarData, mesDaTransacao, paraNumero } from '../lib/moeda';
import { diasDecorridos, mesFinal, noPeriodo, periodoAnterior, rotuloComparacao, rotuloPeriodo, type Periodo } from '../lib/periodo';
import {
  agruparProdutos,
  maioresCompras,
  porDiaDaSemana,
  porFaixaDeHorario,
  produtosMaiorGasto,
  produtosRecorrentes,
  resumir,
  SEM_ESTABELECIMENTO,
  variacoesDePreco,
} from '../lib/analises';
import Estrutura from '../components/Estrutura';
import Aviso from '../components/Aviso';
import { LinkBotao } from '../components/Botao';
import { CloseIcon } from '../components/icons';
import type { Transacao } from '../types';
import EvolucaoMensal, { type PontoMes } from '../components/painel/EvolucaoMensal';
import RankingBarras from '../components/painel/RankingBarras';
import SeletorPeriodo from '../components/painel/SeletorPeriodo';
import VariacaoPrecos from '../components/painel/VariacaoPrecos';
import QuandoGasta from '../components/painel/QuandoGasta';
import { podeRegistrarNo, useContexto } from '../lib/contexto-cliente';

const MAX_CATEGORIAS = 5;
const MAX_ESTABELECIMENTOS = 5;
const MAX_PRODUTOS = 5;
const MESES_EVOLUCAO = 6;

const quantidade = new Intl.NumberFormat('pt-BR', { maximumFractionDigits: 3 });
const plural = (n: number, um: string, varios: string) => `${n} ${n === 1 ? um : varios}`;
/** 2.5 + "KG" → "2,5 kg". */
const formatarQtd = (qtd: number, un: string) => `${quantidade.format(qtd)}${un ? ` ${un.toLowerCase()}` : ''}`;

export default function Dashboard() {
  const [transacoes, setTransacoes] = useState<Transacao[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [erro, setErro] = useState('');
  const [periodo, setPeriodo] = useState<Periodo | null>(null);
  const [categoriaDetalhe, setCategoriaDetalhe] = useState<string | null>(null);
  const podeRegistrar = podeRegistrarNo(useContexto());

  useEffect(() => {
    buscarApi('/api/transacoes')
      .then((res) => res.json())
      .then((data) => {
        if (!data.sucesso) {
          setErro(data.erro || 'Não foi possível carregar suas compras.');
          return;
        }
        setTransacoes(data.transacoes);
        const hoje = new Date();
        const mesAtual = `${hoje.getFullYear()}-${String(hoje.getMonth() + 1).padStart(2, '0')}`;
        // Mês mais recente com compras (a lista vem por ordem de registro, não de data), sem passar do
        // mês atual: uma conta de dezembro registrada em novembro não faz o painel abrir em dezembro.
        const meses = (data.transacoes as Transacao[]).map(mesDaTransacao).sort().reverse();
        setPeriodo({ tipo: 'mes', mes: meses.find((m) => m <= mesAtual) ?? meses[0] ?? mesAtual });
      })
      .catch(() => setErro('Erro de conexão.'))
      .finally(() => setIsLoading(false));
  }, []);

  const mesesDisponiveis = useMemo(() => {
    const meses = new Set(transacoes.map(mesDaTransacao));
    return Array.from(meses).sort().reverse();
  }, [transacoes]);

  const pendentes = useMemo(
    () => transacoes.filter((t) => t.items?.some((i) => i.categoria === '')).length,
    [transacoes],
  );

  const semFonte = useMemo(() => transacoes.filter((t) => !t.agenteOrigem).length, [transacoes]);

  // Total e nº de compras de cada mês (para a evolução e a comparação com o mês anterior).
  const resumoPorMes = useMemo(() => {
    const porMes = new Map<string, { total: number; compras: number }>();
    for (const t of transacoes) {
      const mes = mesDaTransacao(t);
      const r = porMes.get(mes) ?? { total: 0, compras: 0 };
      r.total += paraNumero(t.valorTotal);
      r.compras++;
      porMes.set(mes, r);
    }
    return porMes;
  }, [transacoes]);

  const doPeriodo = useMemo(() => (periodo ? transacoes.filter((t) => noPeriodo(t, periodo)) : []), [transacoes, periodo]);
  const totalAnterior = useMemo(() => {
    if (!periodo) return 0;
    const anterior = periodoAnterior(periodo);
    return transacoes.filter((t) => noPeriodo(t, anterior)).reduce((s, t) => s + paraNumero(t.valorTotal), 0);
  }, [transacoes, periodo]);

  // Meses corridos terminando no mês do período (meses sem compra entram com zero).
  const ultimoMes = periodo ? mesFinal(periodo) : '';
  const evolucao: PontoMes[] = ultimoMes
    ? Array.from({ length: MESES_EVOLUCAO }, (_, i) => deslocarMes(ultimoMes, i - (MESES_EVOLUCAO - 1))).map((mes) => ({
        mes,
        ...(resumoPorMes.get(mes) ?? { total: 0, compras: 0 }),
      }))
    : [];

  const resumo = useMemo(() => resumir(doPeriodo), [doPeriodo]);
  const { total: totalPeriodo, compras: qtdCompras, categorias, semCategoria, fontes, estabelecimentos, maiorCompra } = resumo;
  const produtos = useMemo(() => agruparProdutos(doPeriodo), [doPeriodo]);
  const recorrentes = useMemo(() => produtosRecorrentes(produtos, MAX_PRODUTOS), [produtos]);
  const maiorGasto = useMemo(() => produtosMaiorGasto(produtos, MAX_PRODUTOS), [produtos]);
  const variacoes = useMemo(() => variacoesDePreco(produtos, MAX_PRODUTOS), [produtos]);
  const maioresDoPeriodo = useMemo(() => maioresCompras(doPeriodo, MAX_PRODUTOS), [doPeriodo]);
  const frequentados = useMemo(
    () => [...estabelecimentos].sort((a, b) => b.compras - a.compras || b.valor - a.valor).slice(0, MAX_ESTABELECIMENTOS),
    [estabelecimentos],
  );
  const dias = useMemo(() => porDiaDaSemana(doPeriodo), [doPeriodo]);
  const horarios = useMemo(() => porFaixaDeHorario(doPeriodo), [doPeriodo]);
  const diasNoPeriodo = periodo ? diasDecorridos(periodo) : 0;

  const visiveis = categorias.slice(0, MAX_CATEGORIAS);
  const restante = categorias.slice(MAX_CATEGORIAS).reduce((s, c) => s + c.valor, 0);

  const itensDetalhados = useMemo(() => {
    if (!categoriaDetalhe) return [];
    return doPeriodo
      .flatMap((t) =>
        (t.items ?? [])
          .filter((i) => i.categoria === categoriaDetalhe)
          .map((i) => ({ chave: `${t.id}-${i.id}`, descricao: i.descricao, valor: paraNumero(i.vlTotal), data: t.dataEmissao, estabelecimento: t.estabelecimento })),
      )
      .sort((a, b) => b.valor - a.valor);
  }, [doPeriodo, categoriaDetalhe]);

  const totalDetalhe = itensDetalhados.reduce((s, i) => s + i.valor, 0);

  useEffect(() => {
    if (!categoriaDetalhe) return;
    const fechar = (e: KeyboardEvent) => e.key === 'Escape' && setCategoriaDetalhe(null);
    document.addEventListener('keydown', fechar);
    return () => document.removeEventListener('keydown', fechar);
  }, [categoriaDetalhe]);

  if (isLoading) {
    return (
      <Estrutura>
        <p className="text-texto-3">Carregando…</p>
      </Estrutura>
    );
  }

  if (erro) {
    return (
      <Estrutura>
        <Aviso tipo="erro">{erro}</Aviso>
      </Estrutura>
    );
  }

  // Conta nova: em vez de "R$ 0,00", uma única ação clara.
  if (transacoes.length === 0) {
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
            </>
          ) : (
            <p className="mt-2 text-texto-2">Ainda não há compras aqui.</p>
          )}
        </div>
      </Estrutura>
    );
  }

  return (
    <Estrutura pendentes={pendentes}>
      <section aria-labelledby="titulo-periodo">
        {periodo && <SeletorPeriodo periodo={periodo} meses={mesesDisponiveis} aoMudar={setPeriodo} />}
        <p className="mt-1 text-[36px] md:text-[48px] font-semibold tracking-tight leading-tight">{formatarBRL(totalPeriodo)}</p>
        {periodo && <Variacao atual={totalPeriodo} anterior={totalAnterior} comparacao={rotuloComparacao(periodo)} />}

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
            {semFonte} {semFonte === 1 ? 'compra está' : 'compras estão'} sem fonte pagadora.
          </span>
          <Link href="/historico?semFonte=1" className="font-semibold underline underline-offset-2">Definir agora</Link>
        </Aviso>
      )}

      <div className="mt-10 md:max-w-2xl">
        <EvolucaoMensal
          pontos={evolucao}
          selecionado={periodo?.tipo === 'mes' ? periodo.mes : ''}
          podeSelecionar={(mes) => mesesDisponiveis.includes(mes)}
          aoSelecionar={(mes) => setPeriodo({ tipo: 'mes', mes })}
        />
      </div>

      <div className="mt-10 grid gap-10 lg:grid-cols-2 lg:gap-x-12">
        <RankingBarras
          id="titulo-categorias"
          titulo="Por categoria"
          total={totalPeriodo}
          vazio="Nenhum item categorizado neste período."
          linhas={visiveis.map((c) => ({ ...c, aoClicar: () => setCategoriaDetalhe(c.nome) }))}
          rodape={[
            { nome: `Outras ${categorias.length - MAX_CATEGORIAS} categorias`, valor: restante },
            { nome: 'Sem categoria', valor: semCategoria },
          ]}
        />

        <RankingBarras
          id="titulo-fontes"
          titulo="Por fonte pagadora"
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

      <h2 className="mt-14 text-[20px] font-semibold tracking-tight">Produtos</h2>
      <div className="mt-4 grid gap-10 lg:grid-cols-2 lg:gap-x-12">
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

      <div className="mt-14 md:max-w-2xl">
        <QuandoGasta dias={dias} faixas={horarios.faixas} semHorario={horarios.semHorario} total={totalPeriodo} />
      </div>

      <Link href="/historico" className="mt-6 inline-flex min-h-11 items-center text-[15px] font-medium text-acao hover:underline underline-offset-2">
        Ver todas as compras
      </Link>

      {categoriaDetalhe && (
        <div
          className="fixed inset-0 z-50 flex items-end md:items-center justify-center bg-black/40 md:p-4"
          onClick={() => setCategoriaDetalhe(null)}
        >
          <div
            role="dialog"
            aria-modal="true"
            aria-labelledby="titulo-detalhe"
            onClick={(e) => e.stopPropagation()}
            className="w-full md:max-w-xl max-h-[85vh] flex flex-col bg-superficie rounded-t-xl md:rounded-xl shadow-sm"
          >
            <div className="flex items-start justify-between gap-4 px-5 pt-5 pb-3 border-b border-linha">
              <div>
                <h2 id="titulo-detalhe" className="text-[17px] font-semibold">{categoriaDetalhe}</h2>
                <p className="text-[14px] text-texto-3">{periodo && rotuloPeriodo(periodo)} · <span className="tabular-nums">{formatarBRL(totalDetalhe)}</span></p>
              </div>
              <button
                type="button"
                onClick={() => setCategoriaDetalhe(null)}
                aria-label="Fechar"
                className="w-10 h-10 -mr-2 flex items-center justify-center rounded-lg text-texto-3 hover:bg-black/5"
              >
                <CloseIcon />
              </button>
            </div>
            <ul className="overflow-y-auto divide-y divide-linha px-5" style={{ paddingBottom: 'env(safe-area-inset-bottom)' }}>
              {itensDetalhados.map((item) => (
                <li key={item.chave} className="py-3 flex items-baseline justify-between gap-4">
                  <span className="min-w-0">
                    <span className="block text-[15px] truncate">{item.descricao}</span>
                    <span className="block text-[13px] text-texto-3 truncate">{item.estabelecimento} · {formatarData(item.data)}</span>
                  </span>
                  <span className="valor text-[15px]">{formatarBRL(item.valor)}</span>
                </li>
              ))}
            </ul>
          </div>
        </div>
      )}
    </Estrutura>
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
