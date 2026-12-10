"use client";

// Dados compartilhados pela visão geral (/) e pelas análises completas (/analises): a busca das
// transações e dos saldos, a separação saídas/entradas e o recorte do período.

import { useEffect, useMemo, useState } from 'react';
import { useRouter, useSearchParams } from 'next/navigation';
import { buscarApi } from './cliente';
import { mesDaTransacao, paraNumero } from './moeda';
import { consultaDoPeriodo, noPeriodo, periodoAnterior, periodoDaConsulta, semData, type Periodo } from './periodo';
import { resumir, resumirEntradas } from './analises';
import type { SaldoConta, Transacao } from '../types';

export type DadosPainel = ReturnType<typeof useDadosPainel>;

export function useDadosPainel() {
  const [transacoes, setTransacoes] = useState<Transacao[]>([]);
  const [saldos, setSaldos] = useState<SaldoConta[]>([]);
  const [carregando, setCarregando] = useState(true);
  const [erro, setErro] = useState('');

  useEffect(() => {
    buscarApi('/api/agentes/saldos')
      .then((res) => res.json())
      .then((data) => data.sucesso && setSaldos(data.saldos))
      .catch(() => {});

    buscarApi('/api/transacoes')
      .then((res) => res.json())
      .then((data) => {
        if (data.sucesso) setTransacoes(data.transacoes);
        else setErro(data.erro || 'Não foi possível carregar suas compras.');
      })
      .catch(() => setErro('Erro de conexão.'))
      .finally(() => setCarregando(false));
  }, []);

  /** Meses com algum registro, mais recente primeiro (as opções de mês do seletor). */
  const mesesDisponiveis = useMemo(() => Array.from(new Set(transacoes.map(mesDaTransacao))).sort().reverse(), [transacoes]);

  // Mês em que o painel abre: o mais recente com registros, sem passar do mês atual (uma conta de
  // dezembro registrada em novembro não faz o painel abrir em dezembro). O mês '' (registros sem
  // data) só se não houver outro. null = nenhum registro. Só lê o relógio com dados carregados, ou
  // seja, no navegador.
  const mesPadrao = useMemo<string | null>(() => {
    if (mesesDisponiveis.length === 0) return null;
    const comData = mesesDisponiveis.filter(Boolean);
    if (comData.length === 0) return '';
    const hoje = new Date();
    const mesAtual = `${hoje.getFullYear()}-${String(hoje.getMonth() + 1).padStart(2, '0')}`;
    return comData.find((m) => m <= mesAtual) ?? comData[0];
  }, [mesesDisponiveis]);

  // As análises de gasto olham só as saídas; as entradas entram no balanço. Transferências entre
  // contas próprias não entram em nenhum dos dois (só mudam os saldos das contas).
  const saidas = useMemo(() => transacoes.filter((t) => (t.tipo ?? 'saida') === 'saida'), [transacoes]);
  const entradas = useMemo(() => transacoes.filter((t) => t.tipo === 'entrada'), [transacoes]);

  /** Notas com itens sem categoria. */
  const pendentes = useMemo(() => saidas.filter((t) => t.items?.some((i) => i.categoria === '')).length, [saidas]);
  /** Compras sem conta. */
  const semFonte = useMemo(() => saidas.filter((t) => !t.agenteOrigem).length, [saidas]);

  return { carregando, erro, transacoes, saldos, saidas, entradas, mesesDisponiveis, mesPadrao, pendentes, semFonte };
}

/** O recorte de um período: compras, resumo, total do período anterior e entradas. */
export function useResumoPeriodo(dados: DadosPainel, periodo: Periodo | null) {
  const { saidas, entradas } = dados;
  const doPeriodo = useMemo(() => (periodo ? saidas.filter((t) => noPeriodo(t, periodo)) : []), [saidas, periodo]);
  const totalAnterior = useMemo(() => {
    if (!periodo || semData(periodo)) return 0;
    const anterior = periodoAnterior(periodo);
    return saidas.filter((t) => noPeriodo(t, anterior)).reduce((s, t) => s + paraNumero(t.valorTotal), 0);
  }, [saidas, periodo]);
  const resumo = useMemo(() => resumir(doPeriodo), [doPeriodo]);
  const entradasDoPeriodo = useMemo(() => (periodo ? entradas.filter((t) => noPeriodo(t, periodo)) : []), [entradas, periodo]);
  const resumoEntradas = useMemo(() => resumirEntradas(entradasDoPeriodo), [entradasDoPeriodo]);

  return { doPeriodo, totalAnterior, resumo, resumoEntradas };
}

/**
 * Período do painel, lido da URL (`?mes=…`, `?periodo=30d` ou `?de=…&ate=…`; sem nada, o mês padrão).
 * Assim o link entre a visão geral e as análises mantém o período, recarregar também, e o
 * `cacheComponents` (que guarda o estado das rotas visitadas) não deixa um período "solto" para trás.
 * Usa `useSearchParams`: a página precisa de um limite de Suspense.
 */
export function usePeriodoDaUrl(dados: DadosPainel, rota: string): [Periodo | null, (p: Periodo) => void] {
  const router = useRouter();
  const consulta = useSearchParams().toString();
  const { mesesDisponiveis, mesPadrao } = dados;
  const periodo = useMemo<Periodo | null>(() => {
    const daUrl = periodoDaConsulta(new URLSearchParams(consulta));
    // Um mês sem registros não está entre as opções do seletor: abre no mês padrão.
    if (daUrl && (daUrl.tipo !== 'mes' || mesesDisponiveis.includes(daUrl.mes))) return daUrl;
    return mesPadrao !== null ? { tipo: 'mes', mes: mesPadrao } : null;
  }, [consulta, mesesDisponiveis, mesPadrao]);
  const mudar = (p: Periodo) => router.replace(`${rota}?${consultaDoPeriodo(p)}`, { scroll: false });
  return [periodo, mudar];
}

/**
 * Estado que só vale para o período em que foi escolhido (ex.: o detalhe aberto de uma categoria ou
 * de um dia): ao mudar o período ele some, em vez de mostrar uma lista vazia do período novo.
 */
export function useEscolhaDoPeriodo<T>(periodo: Periodo | null): [T | null, (valor: T | null) => void] {
  const chave = periodo ? consultaDoPeriodo(periodo) : '';
  const [escolha, setEscolha] = useState<{ chave: string; valor: T } | null>(null);
  const atual = escolha && escolha.chave === chave ? escolha.valor : null;
  return [atual, (valor) => setEscolha(valor === null ? null : { chave, valor })];
}
