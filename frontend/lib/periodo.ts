// Período das análises do dashboard: um mês (pelo mês de referência, como sempre foi) ou um
// intervalo de datas (pela data de emissão, a única que tem dia).

import { deslocarMes, formatarData, mesDaTransacao, nomeMes } from './moeda';

export type Periodo =
  | { tipo: 'mes'; mes: string }
  | {
      tipo: 'intervalo';
      /** "AAAA-MM-DD", inclusive. */
      inicio: string;
      /** "AAAA-MM-DD", inclusive. */
      fim: string;
      /** Atalho que gerou o intervalo ("30d", "ano"…), ou 'personalizado'. */
      atalho: AtalhoIntervalo;
    };

export type AtalhoIntervalo = '7d' | '30d' | '90d' | 'ano' | 'personalizado';

export const ATALHOS: { id: Exclude<AtalhoIntervalo, 'personalizado'>; rotulo: string }[] = [
  { id: '7d', rotulo: 'Últimos 7 dias' },
  { id: '30d', rotulo: 'Últimos 30 dias' },
  { id: '90d', rotulo: 'Últimos 90 dias' },
  { id: 'ano', rotulo: 'Este ano' },
];

const DIA_MS = 24 * 60 * 60 * 1000;

/** Data local de hoje, "AAAA-MM-DD". */
export function hoje(): string {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

/** "2026-11-28" + n dias (negativo volta). Em UTC, para o horário de verão não pular dias. */
export function deslocarDia(data: string, n: number): string {
  const [a, m, d] = data.split('-').map(Number);
  return new Date(Date.UTC(a, m - 1, d) + n * DIA_MS).toISOString().slice(0, 10);
}

/** Dias corridos de `inicio` a `fim`, contando os dois. */
export function diasEntre(inicio: string, fim: string): number {
  const ms = (s: string) => {
    const [a, m, d] = s.split('-').map(Number);
    return Date.UTC(a, m - 1, d);
  };
  return Math.round((ms(fim) - ms(inicio)) / DIA_MS) + 1;
}

export function periodoDoAtalho(atalho: Exclude<AtalhoIntervalo, 'personalizado'>, referencia = hoje()): Periodo {
  if (atalho === 'ano') return { tipo: 'intervalo', inicio: `${referencia.slice(0, 4)}-01-01`, fim: referencia, atalho };
  const dias = { '7d': 7, '30d': 30, '90d': 90 }[atalho];
  return { tipo: 'intervalo', inicio: deslocarDia(referencia, -(dias - 1)), fim: referencia, atalho };
}

/**
 * O "mês" dos registros sem data (`mesDaTransacao` = ''): não tem dias, mês anterior nem lugar na
 * linha do tempo, então não entra em comparação, média por dia, evolução nem calendário.
 */
export const semData = (p: Periodo): boolean => p.tipo === 'mes' && p.mes === '';

/** A transação conta neste período? */
export function noPeriodo(t: { mesReferencia?: string; dataEmissao: string }, p: Periodo): boolean {
  if (p.tipo === 'mes') return mesDaTransacao(t) === p.mes;
  return !!t.dataEmissao && t.dataEmissao >= p.inicio && t.dataEmissao <= p.fim;
}

/** Período imediatamente anterior e do mesmo tamanho (para a comparação). */
export function periodoAnterior(p: Periodo): Periodo {
  if (p.tipo === 'mes') return { tipo: 'mes', mes: deslocarMes(p.mes, -1) };
  const dias = diasEntre(p.inicio, p.fim);
  return { tipo: 'intervalo', inicio: deslocarDia(p.inicio, -dias), fim: deslocarDia(p.inicio, -1), atalho: 'personalizado' };
}

/** "novembro de 2026" ou "01/10/2026 a 31/10/2026". */
export function rotuloPeriodo(p: Periodo): string {
  if (p.tipo === 'mes') return nomeMes(p.mes);
  return p.inicio === p.fim ? formatarData(p.inicio) : `${formatarData(p.inicio)} a ${formatarData(p.fim)}`;
}

/** Como o período anterior aparece na comparação: "em outubro" ou "nos 30 dias anteriores". */
export function rotuloComparacao(p: Periodo): string {
  if (semData(p)) return '';
  if (p.tipo === 'mes') return `em ${nomeMes(deslocarMes(p.mes, -1)).replace(/ de \d{4}$/, '')}`;
  const dias = diasEntre(p.inicio, p.fim);
  return dias === 1 ? 'no dia anterior' : `nos ${dias} dias anteriores`;
}

/**
 * Dias usados na média diária: o período inteiro, mas sem contar dias que ainda não chegaram
 * (o mês atual conta até hoje).
 */
export function diasDecorridos(p: Periodo, referencia = hoje()): number {
  if (semData(p)) return 0;
  const [inicio, fim] =
    p.tipo === 'mes' ? [`${p.mes}-01`, deslocarDia(`${deslocarMes(p.mes, 1)}-01`, -1)] : [p.inicio, p.fim];
  const ate = fim < referencia ? fim : referencia;
  return ate < inicio ? 0 : diasEntre(inicio, ate);
}

/** Mês em que termina o período (para posicionar a evolução mensal); sem data, o mês atual. */
export function mesFinal(p: Periodo): string {
  if (semData(p)) return hoje().slice(0, 7);
  return p.tipo === 'mes' ? p.mes : p.fim.slice(0, 7);
}

// ---------- Período na URL (/analises) ----------

const RE_MES = /^\d{4}-(0[1-9]|1[0-2])$/;
/**
 * "AAAA-MM-DD" que existe e com ano a partir de 1900 (o campo de data passa por "0002-…" enquanto o
 * ano é digitado, e o `Date.UTC` trataria anos 0–99 como 1900–1999).
 */
export const dataValida = (s: string | null): s is string =>
  !!s && /^\d{4}-\d{2}-\d{2}$/.test(s) && s >= '1900' && deslocarDia(s, 0) === s;

/**
 * Período → query string: "mes=2026-12", "periodo=30d" ou "de=2026-11-01&ate=2026-11-15". Os atalhos
 * vão pelo nome, para "últimos 30 dias" continuar relativo a hoje quando a página é recarregada.
 */
export function consultaDoPeriodo(p: Periodo): string {
  const q = new URLSearchParams();
  if (p.tipo === 'mes') q.set('mes', p.mes);
  else if (p.atalho !== 'personalizado') q.set('periodo', p.atalho);
  else {
    q.set('de', p.inicio);
    q.set('ate', p.fim);
  }
  return q.toString();
}

/** O contrário de `consultaDoPeriodo`; null se a URL não traz um período válido. */
export function periodoDaConsulta(q: { get(nome: string): string | null }): Periodo | null {
  const mes = q.get('mes');
  // "mes=" vazio é a opção dos registros sem data (mês '').
  if (mes !== null) return mes === '' || RE_MES.test(mes) ? { tipo: 'mes', mes } : null;
  const atalho = ATALHOS.find((a) => a.id === q.get('periodo'));
  if (atalho) return periodoDoAtalho(atalho.id);
  let inicio = q.get('de');
  let fim = q.get('ate');
  if (!dataValida(inicio) || !dataValida(fim)) return null;
  if (inicio > fim) [inicio, fim] = [fim, inicio];
  return { tipo: 'intervalo', inicio, fim, atalho: 'personalizado' };
}
