"use client";

import { Fragment, Suspense, useEffect, useMemo, useState } from 'react';
import { useRouter, useSearchParams } from 'next/navigation';
import { buscarApi } from '../../lib/cliente';
import { formatarBRL, formatarData, mesCurto, mesDaTransacao, nomeMes, paraNumero } from '../../lib/moeda';
import Estrutura from '../../components/Estrutura';
import Aviso from '../../components/Aviso';
import Botao, { LinkBotao, Spinner } from '../../components/Botao';
import { ChevronIcon, TrashIcon } from '../../components/icons';
import type { Item, SaldoConta, Transacao } from '../../types';
import { podeRegistrarNo, useContexto } from '../../lib/contexto-cliente';
import { mexeNaConta, saldoPorDia, saldosApos, valorNaConta } from '../../lib/extrato';
import { useHoje } from '../../lib/relogio';
import { formatarSaldo } from '../../components/SaldosContas';
import LinhaSaldo from '../../components/painel/LinhaSaldo';
import { PedirSeFaltouPermissao } from '../../components/PedirPermissao';
import { EditorDescontos, SeloAcrescimo, ValorItem } from '../../components/Descontos';
import { centavosDe } from '../../lib/desconto';

/** `liquido`: no extrato de uma conta, quanto ela ganhou (+) ou perdeu (−) no mês. */
type Grupo = { mes: string; saidas: number; entradas: number; liquido: number; transacoes: Transacao[] };
type FiltroTipo = 'todas' | Transacao['tipo'];

const FILTROS: { valor: FiltroTipo; rotulo: string }[] = [
  { valor: 'todas', rotulo: 'Tudo' },
  { valor: 'saida', rotulo: 'Saídas' },
  { valor: 'entrada', rotulo: 'Entradas' },
  { valor: 'transferencia', rotulo: 'Transferências' },
];

const tipoDa = (t: Transacao) => t.tipo ?? 'saida';
const ehSaida = (t: Transacao) => tipoDa(t) === 'saida';
const ehEntrada = (t: Transacao) => tipoDa(t) === 'entrada';
const ehTransferencia = (t: Transacao) => tipoDa(t) === 'transferencia';
/** "Conta salário → Conta corrente" (conta removida da lista aparece como tal). */
const rota = (t: Transacao) => `${t.agenteOrigem || 'conta removida'} → ${t.agenteDestino || 'conta removida'}`;
/** Valor com sinal para entradas ("+ R$ 3.000,00"); transferência não tem sinal (não entra nem sai). */
const valorComSinal = (t: Transacao) => (ehEntrada(t) ? `+ ${formatarBRL(t.valorTotal)}` : formatarBRL(t.valorTotal));
const corDoValor = (t: Transacao) => (ehEntrada(t) ? 'text-sucesso' : ehTransferencia(t) ? 'text-texto-3' : '');
const nomeDa = (t: Transacao) =>
  t.estabelecimento || (ehEntrada(t) ? 'Entrada sem descrição' : ehTransferencia(t) ? rota(t) : 'Estabelecimento desconhecido');
const ROTULO_EXCLUIR: Record<Transacao['tipo'], string> = { saida: 'Excluir compra', entrada: 'Excluir entrada', transferencia: 'Excluir transferência' };

/**
 * Mais recente primeiro, por data e horário; no mesmo dia, os sem horário ficam depois dos que têm
 * ("2026-11-10" < "2026-11-1014:30"). Empate: o registrado por último primeiro.
 */
const ordenarPorMomento = (lista: Transacao[]) =>
  [...lista].sort((a, b) => (b.dataEmissao + b.horaEmissao).localeCompare(a.dataEmissao + a.horaEmissao) || b.id - a.id);

/** Minúsculas e sem acento, para a busca achar "acougue" em "Açougue". */
const normalizar = (texto: string) => texto.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();

// useSearchParams exige um limite de Suspense para a rota continuar pré-renderizada.
export default function Historico() {
  return (
    <Suspense
      fallback={
        <Estrutura>
          <h1 className="text-[24px] font-semibold tracking-tight">Histórico</h1>
          <p className="mt-6 text-texto-3">Carregando…</p>
        </Estrutura>
      }
    >
      <ConteudoHistorico />
    </Suspense>
  );
}

function ConteudoHistorico() {
  const router = useRouter();
  const parametros = useSearchParams();
  // ?semFonte=1 (link do dashboard): mostra só as compras sem conta.
  const soSemFonte = parametros.get('semFonte') === '1';
  // ?conta=Nome: extrato dessa conta (valores do ponto de vista dela e saldo após cada registro).
  const conta = parametros.get('conta') ?? '';
  const [saldos, setSaldos] = useState<SaldoConta[]>([]);
  const hoje = useHoje();
  const [transacoes, setTransacoes] = useState<Transacao[]>([]);
  const [usuarioAtual, setUsuarioAtual] = useState('');
  const [isLoading, setIsLoading] = useState(true);
  const [erro, setErro] = useState('');
  const [expandidoId, setExpandidoId] = useState<number | null>(null);
  const [busca, setBusca] = useState('');
  const [filtroTipo, setFiltroTipo] = useState<FiltroTipo>('todas');
  const contexto = useContexto();
  const podeRegistrar = podeRegistrarNo(contexto);
  // Grupo só para consulta (finalizado ou de quem saiu): nada pode ser excluído.
  const somenteLeitura = contexto?.contexto.tipo === 'grupo' && contexto.contexto.somenteLeitura;
  const [listaAgentes, setListaAgentes] = useState<string[]>([]);
  const [listaCategorias, setListaCategorias] = useState<string[]>([]);
  const [listaCategoriasEntrada, setListaCategoriasEntrada] = useState<string[]>([]);

  useEffect(() => {
    buscarApi('/api/categorias-entrada')
      .then((res) => res.json())
      .then((data) => data.sucesso && setListaCategoriasEntrada(data.categoriasEntrada))
      .catch(() => {});

    buscarApi('/api/categorias')
      .then((res) => res.json())
      .then((data) => data.sucesso && setListaCategorias(data.categorias))
      .catch(() => {});

    buscarApi('/api/agentes')
      .then((res) => res.json())
      .then((data) => data.sucesso && setListaAgentes(data.agentes))
      .catch(() => {});

    buscarApi('/api/agentes/saldos')
      .then((res) => res.json())
      .then((data) => data.sucesso && setSaldos(data.saldos))
      .catch(() => {});

    buscarApi('/api/transacoes')
      .then((res) => res.json())
      .then((data) => {
        if (!data.sucesso) {
          setErro(data.erro || 'Não foi possível carregar o histórico.');
          return;
        }
        setTransacoes(ordenarPorMomento(data.transacoes));
      })
      .catch(() => setErro('Erro de conexão.'))
      .finally(() => setIsLoading(false));

    buscarApi('/api/auth/sessao')
      .then((res) => res.json())
      .then((data) => data.sucesso && setUsuarioAtual(data.usuario.nome))
      .catch(() => {});
  }, []);

  // O aviso de "sem conta" (link do dashboard) é sobre compras.
  const semFonte = transacoes.filter((t) => ehSaida(t) && !t.agenteOrigem).length;

  const termo = normalizar(busca.trim());
  const grupos = useMemo(() => {
    const porMes = new Map<string, Grupo>();
    for (const t of transacoes) {
      if (soSemFonte && (t.agenteOrigem || !ehSaida(t))) continue;
      if (conta && !mexeNaConta(t, conta)) continue;
      if (filtroTipo !== 'todas' && tipoDa(t) !== filtroTipo) continue;
      // Busca pelo estabelecimento/descrição, pela categoria da entrada ou por qualquer item da compra.
      if (
        termo &&
        !normalizar(t.estabelecimento).includes(termo) &&
        !normalizar(t.categoriaEntrada ?? '').includes(termo) &&
        !(ehTransferencia(t) && normalizar(rota(t)).includes(termo)) &&
        !t.items.some((i) => normalizar(i.descricao).includes(termo))
      ) continue;
      // O extrato segue as datas, como o do banco (o saldo após cada linha depende dessa ordem).
      const mes = conta && t.dataEmissao ? t.dataEmissao.substring(0, 7) : mesDaTransacao(t);
      const g = porMes.get(mes) ?? { mes, saidas: 0, entradas: 0, liquido: 0, transacoes: [] };
      if (conta) g.liquido += valorNaConta(t, conta);
      // Transferência só move dinheiro entre contas: fica fora dos totais do mês.
      if (ehEntrada(t)) g.entradas += paraNumero(t.valorTotal);
      else if (ehSaida(t)) g.saidas += paraNumero(t.valorTotal);
      g.transacoes.push(t);
      porMes.set(mes, g);
    }
    // O mês de referência pode diferir da data, então a ordem de inserção não garante a dos meses.
    return Array.from(porMes.values()).sort((a, b) => b.mes.localeCompare(a.mes));
  }, [transacoes, soSemFonte, termo, filtroTipo, conta]);

  const encontradas = grupos.reduce((n, g) => n + g.transacoes.length, 0);

  const saldoDaConta = saldos.find((s) => s.nome === conta);
  // Calculados sobre todos os registros da conta, antes da busca e do filtro de tipo.
  const saldoApos = useMemo(() => saldosApos(transacoes, conta, saldoDaConta), [transacoes, conta, saldoDaConta]);
  const pontosSaldo = useMemo(() => saldoPorDia(transacoes, conta, saldoDaConta, hoje), [transacoes, conta, saldoDaConta, hoje]);

  const escolherConta = (nome: string) => {
    setExpandidoId(null);
    router.replace(nome ? `/historico?conta=${encodeURIComponent(nome)}` : '/historico');
  };

  /** Valor mostrado na linha: no extrato, com o sinal do ponto de vista da conta. */
  const valorDaLinha = (t: Transacao) => {
    if (!conta) return { texto: valorComSinal(t), cor: corDoValor(t) };
    const v = valorNaConta(t, conta);
    return { texto: `${v > 0 ? '+' : '−'} ${formatarBRL(Math.abs(v))}`, cor: v > 0 ? 'text-sucesso' : '' };
  };
  const saldoDaLinha = (t: Transacao) =>
    saldoApos.has(t.id) ? <span className="block text-[12px] font-normal text-texto-3">saldo {formatarSaldo(saldoApos.get(t.id)!)}</span> : null;

  const pendentes = transacoes.filter((t) => t.items?.some((i) => i.categoria === '')).length;
  const temEntradas = transacoes.some(ehEntrada);
  const temOutrosTipos = transacoes.some((t) => !ehSaida(t));
  const termoEncontradas =
    filtroTipo === 'entrada'
      ? ['entrada encontrada', 'entradas encontradas']
      : filtroTipo === 'transferencia'
        ? ['transferência encontrada', 'transferências encontradas']
        : ['registro encontrado', 'registros encontrados'];
  const alternar = (id: number) => setExpandidoId(expandidoId === id ? null : id);

  const mostrarTodas = () => router.replace('/historico');

  // A data ou o horário podem ter mudado: reordena.
  const aoSalvarCabecalho = (atualizada: Transacao) =>
    setTransacoes((lista) => ordenarPorMomento(lista.map((t) => (t.id === atualizada.id ? atualizada : t))));

  const aoExcluir = (id: number) => {
    setTransacoes((lista) => lista.filter((t) => t.id !== id));
    setExpandidoId(null);
  };

  // "conta em dez/2026" quando a compra conta num mês diferente do da nota.
  const contaEmOutroMes = (t: Transacao) => {
    const mes = mesDaTransacao(t);
    return mes === t.dataEmissao.substring(0, 7) ? '' : `conta em ${mesCurto(mes)}/${mes.substring(0, 4)}`;
  };

  /** "Registrado por" só interessa quando foi outra pessoa. */
  const detalhes = (t: Transacao) =>
    (ehEntrada(t)
      ? ['Entrada', t.categoriaEntrada, t.agenteOrigem ? `em ${t.agenteOrigem}` : '']
      : ehTransferencia(t)
        ? ['Transferência', t.estabelecimento ? rota(t) : '']
        : [t.agenteOrigem || 'sem conta']
    )
      .concat(t.usuario && t.usuario !== usuarioAtual ? `por ${t.usuario}` : '')
      // No extrato, o nome da própria conta é redundante.
      .filter((x) => x && (!conta || (x !== conta && x !== `em ${conta}`)))
      .join(' · ');

  const painel = (t: Transacao) => (
    <>
      <EditarCabecalho transacao={t} agentes={listaAgentes} categoriasEntrada={listaCategoriasEntrada} aoSalvar={aoSalvarCabecalho} />
      {ehSaida(t) && <TabelaItens transacao={t} categorias={listaCategorias} editavel={!somenteLeitura} aoSalvar={aoSalvarCabecalho} />}
      {!somenteLeitura && <ExcluirTransacao transacao={t} aoExcluir={aoExcluir} />}
    </>
  );

  return (
    <Estrutura pendentes={pendentes}>
      <h1 className="text-[24px] font-semibold tracking-tight">Histórico</h1>

      {isLoading ? (
        <p className="mt-6 text-texto-3">Carregando…</p>
      ) : erro ? (
        <Aviso tipo="erro" className="mt-6">{erro}</Aviso>
      ) : transacoes.length === 0 ? (
        <div className="mt-6">
          <p className="text-texto-2">Nada registrado ainda.</p>
          {podeRegistrar && (
            <div className="mt-4 flex flex-wrap gap-2">
              <LinkBotao href="/nova-transacao">Registrar compra</LinkBotao>
              <LinkBotao href="/nova-entrada" variante="secundario">Registrar entrada</LinkBotao>
            </div>
          )}
        </div>
      ) : (
        <>
        {conta && (
          <section aria-labelledby="titulo-extrato" className="mt-4 rounded-lg border border-linha bg-superficie p-4 md:max-w-3xl">
            <div className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1">
              <h2 id="titulo-extrato" className="text-[15px] font-semibold">Extrato · {conta}</h2>
              {saldoDaConta && (
                <p className={`valor text-[20px] font-semibold ${paraNumero(saldoDaConta.saldo) < 0 ? 'text-erro' : ''}`}>{formatarSaldo(saldoDaConta.saldo)}</p>
              )}
            </div>
            <p className="mt-0.5 text-[13px] text-texto-3">
              {saldoDaConta?.saldoInformado
                ? `Saldo atual: informado em ${formatarData(saldoDaConta.referencia)} + movimentações depois.`
                : 'Sem saldo informado: o valor é só a soma das movimentações registradas.'}{' '}
              <a href="/agentes" className="text-acao underline underline-offset-2">{saldoDaConta?.saldoInformado ? 'Ajustar' : 'Informar saldo'}</a>
            </p>
            {pontosSaldo.length >= 2 && <LinhaSaldo pontos={pontosSaldo} className="mt-4" />}
          </section>
        )}
        <div className="mt-6 md:max-w-md">
          {listaAgentes.length > 0 && !soSemFonte && (
            <div className="mb-3">
              <label htmlFor="filtro-conta" className="block text-[13px] text-texto-3">Conta</label>
              <div className="relative mt-1">
                <select
                  id="filtro-conta"
                  value={conta}
                  onChange={(e) => escolherConta(e.target.value)}
                  className="w-full min-h-11 rounded-lg border border-linha-forte bg-superficie pl-3 pr-9 text-[15px] outline-none focus:border-acao appearance-none"
                >
                  <option value="">Todas as contas</option>
                  {(conta && !listaAgentes.includes(conta) ? [conta, ...listaAgentes] : listaAgentes).map((ag) => <option key={ag} value={ag}>{ag}</option>)}
                </select>
                <ChevronIcon className="absolute right-3 top-1/2 -translate-y-1/2 pointer-events-none text-texto-3" />
              </div>
            </div>
          )}
          {temOutrosTipos && !soSemFonte && (
            <div role="group" aria-label="Mostrar" className="mb-3 inline-flex rounded-lg bg-black/5 p-1">
              {FILTROS.map((f) => (
                <button
                  key={f.valor}
                  type="button"
                  aria-pressed={filtroTipo === f.valor}
                  onClick={() => setFiltroTipo(f.valor)}
                  className={`min-h-9 px-4 rounded-md text-[14px] ${
                    filtroTipo === f.valor ? 'bg-superficie font-semibold text-texto shadow-sm' : 'text-texto-2 hover:text-texto'
                  }`}
                >
                  {f.rotulo}
                </button>
              ))}
            </div>
          )}
          <label htmlFor="busca" className="sr-only">Buscar compras e entradas</label>
          <input
            id="busca"
            type="search"
            value={busca}
            onChange={(e) => setBusca(e.target.value)}
            placeholder={temEntradas ? 'Buscar por estabelecimento, item ou entrada' : temOutrosTipos ? 'Buscar por estabelecimento, item ou conta' : 'Buscar por estabelecimento ou item'}
            className="w-full min-h-11 rounded-lg border border-linha-forte bg-superficie px-3 text-[15px] outline-none focus:border-acao"
          />
          {termo && (
            <p role="status" className="mt-2 text-[14px] text-texto-3">
              {encontradas === 0
                ? `Nada encontrado para “${busca.trim()}”.`
                : `${encontradas} ${encontradas === 1 ? termoEncontradas[0] : termoEncontradas[1]}.`}
            </p>
          )}
        </div>
        {soSemFonte && (
          <Aviso tipo={semFonte > 0 ? 'alerta' : 'sucesso'} className="mt-6 flex flex-wrap items-center justify-between gap-x-4 gap-y-1">
            <span>
              {semFonte > 0
                ? `${semFonte} ${semFonte === 1 ? 'compra' : 'compras'} sem conta. Abra cada uma para definir.`
                : 'Todas as compras têm conta.'}
            </span>
            <button type="button" onClick={mostrarTodas} className="font-semibold underline underline-offset-2">
              Mostrar todas
            </button>
          </Aviso>
        )}
        {grupos.map((g) => (
          <section key={g.mes} aria-labelledby={`mes-${g.mes}`} className="mt-8">
            <div className="flex items-baseline justify-between gap-4 pb-2 border-b border-linha-forte">
              <h2 id={`mes-${g.mes}`} className="text-[15px] font-semibold first-letter:uppercase">{nomeMes(g.mes)}</h2>
              {conta ? (
                <span className={`valor text-[15px] font-semibold ${g.liquido > 0 ? 'text-sucesso' : ''}`}>
                  {g.liquido > 0 ? '+' : g.liquido < 0 ? '−' : ''} {formatarBRL(Math.abs(g.liquido))}
                </span>
              ) : (
              <span className="flex items-baseline gap-3">
                {g.entradas > 0 && <span className="valor text-[15px] font-semibold text-sucesso">+ {formatarBRL(g.entradas)}</span>}
                {(g.saidas > 0 || (g.entradas === 0 && g.transacoes.some(ehSaida))) && <span className="valor text-[15px] font-semibold">{formatarBRL(g.saidas)}</span>}
              </span>
              )}
            </div>

            {/* Desktop: tabela */}
            <table className="hidden md:table w-full text-[15px]">
              <thead className="sr-only">
                <tr><th>Data</th><th>Estabelecimento</th><th>Pago com</th><th>Valor</th><th></th></tr>
              </thead>
              <tbody>
                {g.transacoes.map((t) => (
                  <Fragment key={t.id}>
                    <tr
                      onClick={() => alternar(t.id)}
                      className="border-b border-linha cursor-pointer hover:bg-black/[0.02]"
                    >
                      <td className="py-3 pr-4 w-28 text-texto-2 tabular-nums">
                        {formatarData(t.dataEmissao)}
                        {t.horaEmissao && <span className="block text-[12px] text-texto-3">{t.horaEmissao}</span>}
                        {contaEmOutroMes(t) && <span className="block whitespace-nowrap text-[12px] text-texto-3">{contaEmOutroMes(t)}</span>}
                      </td>
                      <td className="py-3 pr-4">
                        <button
                          type="button"
                          aria-expanded={expandidoId === t.id}
                          onClick={(e) => { e.stopPropagation(); alternar(t.id); }}
                          className="text-left hover:underline underline-offset-2"
                        >
                          {nomeDa(t)}
                        </button>
                      </td>
                      <td className="py-3 pr-4 text-texto-3">{detalhes(t)}</td>
                      <td className={`py-3 valor font-medium ${valorDaLinha(t).cor}`}>{valorDaLinha(t).texto}{saldoDaLinha(t)}</td>
                      <td className="py-3 pl-2 w-8 text-texto-3">
                        <ChevronIcon className={`transition-transform ${expandidoId === t.id ? 'rotate-180' : ''}`} />
                      </td>
                    </tr>
                    {expandidoId === t.id && (
                      <tr className="border-b border-linha">
                        <td></td>
                        <td colSpan={4} className="pb-4 pt-1">{painel(t)}</td>
                      </tr>
                    )}
                  </Fragment>
                ))}
              </tbody>
            </table>

            {/* Mobile: lista */}
            <ul className="md:hidden divide-y divide-linha">
              {g.transacoes.map((t) => (
                <li key={t.id}>
                  <button
                    type="button"
                    onClick={() => alternar(t.id)}
                    aria-expanded={expandidoId === t.id}
                    className="w-full py-3 text-left"
                  >
                    <span className="flex items-baseline justify-between gap-3">
                      <span className="text-[15px] truncate">{nomeDa(t)}</span>
                      <span className={`valor text-[15px] font-medium ${valorDaLinha(t).cor}`}>{valorDaLinha(t).texto}{saldoDaLinha(t)}</span>
                    </span>
                    <span className="block text-[13px] text-texto-3 truncate">
                      {formatarData(t.dataEmissao)}{t.horaEmissao && ` às ${t.horaEmissao}`}{contaEmOutroMes(t) && ` · ${contaEmOutroMes(t)}`}{detalhes(t) && ` · ${detalhes(t)}`}
                    </span>
                  </button>
                  {expandidoId === t.id && (
                    <div className="pb-4">{painel(t)}</div>
                  )}
                </li>
              ))}
            </ul>
          </section>
        ))}
        </>
      )}
    </Estrutura>
  );
}

const campoBase = 'rounded-lg border border-linha-forte bg-superficie pl-3 pr-9 outline-none focus:border-acao appearance-none';
const campo = `min-h-11 text-[15px] ${campoBase}`;

/** Data, horário, conta (na entrada, conta e categoria; na transferência, origem e destino) e mês de referência de um registro, salvos juntos. */
function EditarCabecalho({
  transacao,
  agentes,
  categoriasEntrada,
  aoSalvar,
}: {
  transacao: Transacao;
  agentes: string[];
  categoriasEntrada: string[];
  aoSalvar: (t: Transacao) => void;
}) {
  const entrada = ehEntrada(transacao);
  const transferencia = ehTransferencia(transacao);
  const [destino, setDestino] = useState(transacao.agenteDestino ?? '');
  const idDestino = `destino-${transacao.id}`;
  const mesAtual = mesDaTransacao(transacao);
  const [data, setData] = useState(transacao.dataEmissao);
  const [hora, setHora] = useState(transacao.horaEmissao);
  const idData = `data-${transacao.id}`;
  const idHora = `hora-${transacao.id}`;
  // Mês da data (talvez editada): sem mês de referência próprio, o registro segue ele.
  const mesDaNota = (data || transacao.dataEmissao).substring(0, 7);
  const [escolhida, setEscolhida] = useState(transacao.agenteOrigem);
  const [categoria, setCategoria] = useState(transacao.categoriaEntrada ?? '');
  const idCategoria = `categoria-entrada-${transacao.id}`;
  // null = acompanha o mês da data (inclusive se a data for trocada aqui).
  const [mes, setMes] = useState<string | null>(transacao.mesReferencia || null);
  const [salvando, setSalvando] = useState(false);
  const [erro, setErro] = useState('');
  const idFonte = `fonte-${transacao.id}`;
  const idMes = `mes-referencia-${transacao.id}`;

  // Campo de mês apagado = volta para o mês da nota.
  const mesEscolhido = mes || mesDaNota;
  const alterou =
    data !== transacao.dataEmissao ||
    hora !== transacao.horaEmissao ||
    escolhida !== transacao.agenteOrigem ||
    mesEscolhido !== mesAtual ||
    (entrada && categoria !== (transacao.categoriaEntrada ?? '')) ||
    (transferencia && destino !== (transacao.agenteDestino ?? ''));

  const salvar = async () => {
    if (!data) { setErro('Informe a data.'); return; }
    setSalvando(true);
    setErro('');
    // Mesmo mês da nota = sem referência própria (o servidor grava null).
    const atualizada = {
      ...transacao,
      dataEmissao: data,
      horaEmissao: hora,
      agenteOrigem: escolhida,
      mesReferencia: mesEscolhido === mesDaNota ? '' : mesEscolhido,
      ...(entrada ? { categoriaEntrada: categoria } : {}),
      ...(transferencia ? { agenteDestino: destino } : {}),
    };
    try {
      // O PUT substitui a transação inteira (itens ausentes seriam apagados), então vai tudo.
      const res = await buscarApi('/api/transacoes', {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(atualizada),
      });
      if (res.ok) {
        aoSalvar(atualizada);
      } else {
        const data = await res.json().catch(() => null);
        setErro(data?.erro || 'Não foi possível salvar.');
      }
    } catch {
      setErro('Erro de conexão.');
    } finally {
      setSalvando(false);
    }
  };

  // Fonte cadastrada antes e depois excluída continua aparecendo como opção atual.
  const opcoes = transacao.agenteOrigem && !agentes.includes(transacao.agenteOrigem) ? [transacao.agenteOrigem, ...agentes] : agentes;
  const opcoesDestino = transacao.agenteDestino && !agentes.includes(transacao.agenteDestino) ? [transacao.agenteDestino, ...agentes] : agentes;
  const opcoesCategoria =
    transacao.categoriaEntrada && !categoriasEntrada.includes(transacao.categoriaEntrada)
      ? [transacao.categoriaEntrada, ...categoriasEntrada]
      : categoriasEntrada;

  return (
    <div className="mb-3">
      <div className="flex flex-wrap items-end gap-x-3 gap-y-2">
        <div>
          <label htmlFor={idData} className="block text-[13px] text-texto-3">Data</label>
          <input
            id={idData}
            type="date"
            value={data}
            onChange={(e) => { setData(e.target.value); setErro(''); }}
            className="mt-1 min-h-11 rounded-lg border border-linha-forte bg-superficie px-3 text-[15px] outline-none focus:border-acao"
          />
        </div>
        <div>
          <label htmlFor={idHora} className="block text-[13px] text-texto-3">Horário</label>
          <input
            id={idHora}
            type="time"
            value={hora}
            onChange={(e) => setHora(e.target.value)}
            className="mt-1 min-h-11 rounded-lg border border-linha-forte bg-superficie px-3 text-[15px] outline-none focus:border-acao"
          />
        </div>
        {entrada && (
          <div>
            <label htmlFor={idCategoria} className="block text-[13px] text-texto-3">Categoria</label>
            <div className="relative mt-1">
              <select id={idCategoria} value={categoria} onChange={(e) => setCategoria(e.target.value)} className={campo}>
                <option value="">Sem categoria</option>
                {opcoesCategoria.map((c) => <option key={c} value={c}>{c}</option>)}
              </select>
              <ChevronIcon className="absolute right-3 top-1/2 -translate-y-1/2 pointer-events-none text-texto-3" />
            </div>
          </div>
        )}
        <div>
          <label htmlFor={idFonte} className="block text-[13px] text-texto-3">{entrada ? 'Recebido em' : transferencia ? 'De' : 'Pago com'}</label>
          <div className="relative mt-1">
            <select id={idFonte} value={escolhida} onChange={(e) => setEscolhida(e.target.value)} className={campo}>
              <option value="">Sem conta</option>
              {opcoes.map((ag) => <option key={ag} value={ag}>{ag}</option>)}
            </select>
            <ChevronIcon className="absolute right-3 top-1/2 -translate-y-1/2 pointer-events-none text-texto-3" />
          </div>
        </div>
        {transferencia && (
          <div>
            <label htmlFor={idDestino} className="block text-[13px] text-texto-3">Para</label>
            <div className="relative mt-1">
              <select id={idDestino} value={destino} onChange={(e) => setDestino(e.target.value)} className={campo}>
                <option value="">Sem conta</option>
                {opcoesDestino.map((ag) => <option key={ag} value={ag}>{ag}</option>)}
              </select>
              <ChevronIcon className="absolute right-3 top-1/2 -translate-y-1/2 pointer-events-none text-texto-3" />
            </div>
          </div>
        )}
        <div>
          <label htmlFor={idMes} className="block text-[13px] text-texto-3">Conta no mês</label>
          <input
            id={idMes}
            type="month"
            value={mesEscolhido}
            onChange={(e) => setMes(e.target.value || null)}
            className="mt-1 min-h-11 rounded-lg border border-linha-forte bg-superficie px-3 text-[15px] outline-none focus:border-acao"
          />
        </div>
        {alterou && (
          <Botao onClick={salvar} disabled={salvando}>
            {salvando ? <><Spinner /> Salvando…</> : 'Salvar'}
          </Botao>
        )}
      </div>
      {agentes.length === 0 && (
        <p className="mt-1 text-[13px] text-texto-3">
          Nenhuma conta cadastrada. <a href="/agentes" className="text-acao underline underline-offset-2">Cadastrar</a>
        </p>
      )}
      {erro && <p role="alert" className="mt-1 text-[13px] text-erro">{erro}</p>}
      <PedirSeFaltouPermissao mensagem={erro} />
    </div>
  );
}

/** Exclusão com confirmação em linha (sem diálogo do navegador). */
function ExcluirTransacao({ transacao, aoExcluir }: { transacao: Transacao; aoExcluir: (id: number) => void }) {
  const [confirmando, setConfirmando] = useState(false);
  const [excluindo, setExcluindo] = useState(false);
  const [erro, setErro] = useState('');

  const excluir = async () => {
    setExcluindo(true);
    setErro('');
    try {
      const res = await buscarApi('/api/transacoes', {
        method: 'DELETE',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ id: transacao.id }),
      });
      if (res.ok) {
        aoExcluir(transacao.id);
        return;
      }
      const data = await res.json().catch(() => null);
      setErro(data?.erro || 'Não foi possível excluir.');
    } catch {
      setErro('Erro de conexão.');
    }
    setExcluindo(false);
  };

  return (
    <div className="mt-3">
      {confirmando ? (
        <div role="group" aria-label="Confirmar exclusão" className="rounded-lg bg-erro-suave p-3">
          {ehEntrada(transacao) ? (
            <p className="text-[14px]">
              Excluir a entrada <strong>{nomeDa(transacao)}</strong> de {formatarBRL(transacao.valorTotal)}? Não dá para desfazer.
            </p>
          ) : ehTransferencia(transacao) ? (
            <p className="text-[14px]">
              Excluir a transferência <strong>{rota(transacao)}</strong> de {formatarBRL(transacao.valorTotal)}? Os saldos das duas contas voltam ao que eram. Não dá para desfazer.
            </p>
          ) : (
            <p className="text-[14px]">
              Excluir a compra em <strong>{transacao.estabelecimento || 'estabelecimento desconhecido'}</strong> de{' '}
              {formatarBRL(transacao.valorTotal)}? Os itens também serão apagados e não dá para desfazer.
            </p>
          )}
          <div className="mt-2 flex flex-wrap gap-2">
            <Botao variante="perigo" onClick={excluir} disabled={excluindo}>
              {excluindo ? <><Spinner /> Excluindo…</> : 'Excluir'}
            </Botao>
            <Botao variante="secundario" onClick={() => { setConfirmando(false); setErro(''); }} disabled={excluindo}>
              Cancelar
            </Botao>
          </div>
        </div>
      ) : (
        <Botao variante="perigoDiscreto" onClick={() => setConfirmando(true)} className="-ml-4">
          <TrashIcon /> {ROTULO_EXCLUIR[tipoDa(transacao)]}
        </Botao>
      )}
      {erro && <p role="alert" className="mt-1 text-[13px] text-erro">{erro}</p>}
      <PedirSeFaltouPermissao mensagem={erro} />
    </div>
  );
}

/** Itens da compra; a categoria de cada um pode ser trocada e salva de uma vez. */
function TabelaItens({
  transacao,
  categorias,
  editavel,
  aoSalvar,
}: {
  transacao: Transacao;
  categorias: string[];
  editavel: boolean;
  aoSalvar: (t: Transacao) => void;
}) {
  const itens = transacao.items;
  const originais = () => Object.fromEntries(itens.map((i) => [i.id, i.categoria]));
  const [escolhidas, setEscolhidas] = useState<Record<number, string>>(originais);
  const [salvando, setSalvando] = useState(false);
  const [erro, setErro] = useState('');
  // A página monta esta tabela duas vezes (desktop e mobile): quando uma salva, a outra
  // recebe os itens novos e precisa descartar as escolhas antigas.
  const [itensBase, setItensBase] = useState(itens);
  if (itensBase !== itens) {
    setItensBase(itens);
    setEscolhidas(originais());
  }

  const alterou = itens.some((i) => (escolhidas[i.id] ?? i.categoria) !== i.categoria);
  const podeEditar = editavel && categorias.length > 0;

  const escolher = (id: number, categoria: string) => setEscolhidas((atual) => ({ ...atual, [id]: categoria }));
  const aplicarATodos = (categoria: string) =>
    categoria && setEscolhidas(Object.fromEntries(itens.map((i) => [i.id, categoria])));
  const descartar = () => { setEscolhidas(originais()); setErro(''); };

  const [ajustandoDescontos, setAjustandoDescontos] = useState(false);
  const temDesconto = centavosDe(transacao.desconto) > 0;

  const salvar = async (descontos?: string[]) => {
    setSalvando(true);
    setErro('');
    const atualizada = {
      ...transacao,
      items: itens.map((i, k) => ({
        ...i,
        // Descontos só se ajustam sem categorias pendentes (o botão some), então as escolhas valem nos dois casos.
        categoria: escolhidas[i.id] ?? i.categoria,
        desconto: descontos ? descontos[k] : i.desconto,
      })),
    };
    try {
      // O PUT substitui a transação inteira (itens ausentes seriam apagados), então vai tudo.
      const res = await buscarApi('/api/transacoes', {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(atualizada),
      });
      if (res.ok) {
        aoSalvar(atualizada);
        if (descontos) setAjustandoDescontos(false);
      } else {
        const data = await res.json().catch(() => null);
        setErro(data?.erro || 'Não foi possível salvar.');
      }
    } catch {
      setErro('Erro de conexão.');
    } finally {
      setSalvando(false);
    }
  };

  /** Categoria excluída não existe mais (o item volta a "sem categoria"), mas garante a opção atual. */
  const opcoesPara = (atual: string) => (atual && !categorias.includes(atual) ? [atual, ...categorias] : categorias);

  const seletor = (item: Item) => {
    const valor = escolhidas[item.id] ?? item.categoria;
    return (
      <div className="relative">
        <select
          aria-label={`Categoria de ${item.descricao}`}
          value={valor}
          onChange={(e) => escolher(item.id, e.target.value)}
          className={`min-h-9 ${campoBase} w-full text-[14px] ${valor ? '' : 'text-alerta'}`}
        >
          <option value="">Sem categoria</option>
          {opcoesPara(valor).map((c) => <option key={c} value={c}>{c}</option>)}
        </select>
        <ChevronIcon className="absolute right-3 top-1/2 -translate-y-1/2 pointer-events-none text-texto-3" />
      </div>
    );
  };

  return (
    <div>
      {podeEditar && itens.length > 1 && (
        <div className="mb-2 flex flex-wrap items-center gap-2">
          <label htmlFor={`todos-${transacao.id}`} className="text-[13px] text-texto-3">Todos os itens:</label>
          <div className="relative">
            <select
              id={`todos-${transacao.id}`}
              value=""
              onChange={(e) => aplicarATodos(e.target.value)}
              className={`min-h-9 ${campoBase} text-[14px]`}
            >
              <option value="">Escolher categoria…</option>
              {categorias.map((c) => <option key={c} value={c}>{c}</option>)}
            </select>
            <ChevronIcon className="absolute right-3 top-1/2 -translate-y-1/2 pointer-events-none text-texto-3" />
          </div>
        </div>
      )}
      <div className="overflow-x-auto rounded-lg bg-black/[0.03] px-3">
        <table className="w-full text-[14px]">
          <thead>
            <tr className="text-[13px] text-texto-3 text-left">
              <th className="py-2 pr-3 font-medium">Item</th>
              <th className="py-2 pr-3 font-medium hidden sm:table-cell">Categoria</th>
              <th className="py-2 font-medium text-right">Total</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-linha">
            {itens.map((item) => (
              <tr key={item.id}>
                <td className="py-2 pr-3">
                  <span className="block">{item.descricao}{item.acrescimo && <SeloAcrescimo />}</span>
                  <span className="block text-[13px] text-texto-3 tabular-nums">
                    {item.qtd} {item.un} × {formatarBRL(item.vlUnit)}
                    {!podeEditar && <span className="sm:hidden">{item.categoria ? ` · ${item.categoria}` : ''}</span>}
                  </span>
                  {podeEditar && <div className="mt-1 sm:hidden">{seletor(item)}</div>}
                </td>
                <td className="py-2 pr-3 hidden sm:table-cell text-texto-2 sm:min-w-44">
                  {podeEditar ? seletor(item) : item.categoria || <span className="text-alerta">Sem categoria</span>}
                </td>
                <td className="py-2 valor align-top"><ValorItem item={item} /></td>
              </tr>
            ))}
          </tbody>
          {temDesconto && (
            <tfoot>
              <tr className="border-t border-linha-forte text-sucesso">
                <td className="py-2 pr-3">Desconto</td>
                <td className="hidden sm:table-cell"></td>
                <td className="py-2 valor">− {formatarBRL(transacao.desconto)}</td>
              </tr>
            </tfoot>
          )}
        </table>
      </div>
      {temDesconto && editavel && !ajustandoDescontos && !alterou && (
        <button
          type="button"
          onClick={() => { setAjustandoDescontos(true); setErro(''); }}
          className="mt-2 min-h-9 text-[13px] font-semibold text-acao underline underline-offset-2"
        >
          Ajustar desconto por item
        </button>
      )}
      {ajustandoDescontos && (
        <div className="mt-2">
          <EditorDescontos
            itens={itens}
            desconto={transacao.desconto}
            aoConfirmar={(descontos) => salvar(descontos)}
            aoCancelar={() => { setAjustandoDescontos(false); setErro(''); }}
            salvando={salvando}
            rotuloConfirmar="Salvar descontos"
          />
        </div>
      )}
      {alterou && (
        <div className="mt-2 flex flex-wrap gap-2">
          <Botao onClick={() => salvar()} disabled={salvando}>
            {salvando ? <><Spinner /> Salvando…</> : 'Salvar categorias'}
          </Botao>
          <Botao variante="secundario" onClick={descartar} disabled={salvando}>
            Descartar
          </Botao>
        </div>
      )}
      {erro && <p role="alert" className="mt-1 text-[13px] text-erro">{erro}</p>}
      <PedirSeFaltouPermissao mensagem={erro} />
    </div>
  );
}
