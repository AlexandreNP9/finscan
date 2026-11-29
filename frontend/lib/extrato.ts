// Extrato de uma conta (agente): o que cada registro fez com ela e o saldo depois de cada um.
// Funções puras sobre as transações como vêm da API (valores em string BR). As somas são feitas
// em centavos inteiros para não acumular erro de ponto flutuante.

import { paraNumero } from './moeda';
import type { SaldoConta, Transacao } from '../types';

const centavos = (valor: string) => Math.round(paraNumero(valor) * 100);
const tipoDa = (t: Transacao) => t.tipo ?? 'saida';

/** O registro mexe nesta conta? (saída/entrada pela conta, ou transferência de/para ela) */
export function mexeNaConta(t: Transacao, conta: string): boolean {
  return t.agenteOrigem === conta || (tipoDa(t) === 'transferencia' && t.agenteDestino === conta);
}

/** Valor do registro do ponto de vista da conta, em reais: + entrou, − saiu, 0 se não mexe nela. */
export function valorNaConta(t: Transacao, conta: string): number {
  return centavosNaConta(t, conta) / 100;
}

function centavosNaConta(t: Transacao, conta: string): number {
  const v = centavos(t.valorTotal);
  const tipo = tipoDa(t);
  if (tipo === 'transferencia') return t.agenteDestino === conta ? v : t.agenteOrigem === conta ? -v : 0;
  if (t.agenteOrigem !== conta) return 0;
  return tipo === 'entrada' ? v : -v;
}

/** Mesma regra de `listarSaldos` (servidor): conta no saldo o que é sem data ou posterior ao dia informado. */
export function contaNoSaldo(t: Transacao, referencia: string): boolean {
  return !referencia || !t.dataEmissao || t.dataEmissao > referencia;
}

/**
 * Saldo da conta logo depois de cada registro (id → reais), a partir do saldo atual, andando do
 * mais recente para o mais antigo. `ordenadas` já vem do mais recente para o mais antigo (data +
 * horário). Só para contas com saldo informado e registros depois do dia informado; os demais
 * ficam de fora do mapa.
 */
export function saldosApos(ordenadas: Transacao[], conta: string, saldo: SaldoConta | undefined): Map<number, number> {
  const mapa = new Map<number, number>();
  if (!saldo?.saldoInformado) return mapa;
  let corrente = centavos(saldo.saldo);
  for (const t of ordenadas) {
    if (!mexeNaConta(t, conta) || !contaNoSaldo(t, saldo.referencia)) continue;
    mapa.set(t.id, corrente / 100);
    corrente -= centavosNaConta(t, conta);
  }
  return mapa;
}

export type PontoSaldo = { dia: string; saldo: number };

/**
 * Saldo ao fim de cada dia, do dia informado até `ate` (normalmente hoje, ou o último registro se
 * for depois). Registros sem data entram no último dia, para o ponto final bater com o saldo atual.
 */
export function saldoPorDia(transacoes: Transacao[], conta: string, saldo: SaldoConta | undefined, ate: string): PontoSaldo[] {
  if (!saldo?.saldoInformado || !saldo.referencia || !ate) return [];
  const doDia = new Map<string, number>();
  let semData = 0;
  let movimento = 0;
  let ultimo = ate;
  for (const t of transacoes) {
    if (!mexeNaConta(t, conta) || !contaNoSaldo(t, saldo.referencia)) continue;
    const v = centavosNaConta(t, conta);
    movimento += v;
    if (!t.dataEmissao) semData += v;
    else {
      doDia.set(t.dataEmissao, (doDia.get(t.dataEmissao) ?? 0) + v);
      if (t.dataEmissao > ultimo) ultimo = t.dataEmissao;
    }
  }

  const pontos: PontoSaldo[] = [];
  let corrente = centavos(saldo.saldo) - movimento; // o saldo informado
  const dia = new Date(`${saldo.referencia}T12:00:00`);
  for (let i = 0; i < 3700; i++) {
    const iso = dia.toLocaleDateString('sv-SE');
    if (iso > ultimo) break;
    corrente += doDia.get(iso) ?? 0;
    if (iso === ultimo) corrente += semData;
    pontos.push({ dia: iso, saldo: corrente / 100 });
    dia.setDate(dia.getDate() + 1);
  }
  return pontos;
}
