// Cálculos do dashboard sobre as compras de um período (já filtradas). Funções puras: recebem as
// transações como vêm da API (valores em string BR) e devolvem números para exibição. Todas,
// menos `resumirEntradas`, esperam só saídas (o dashboard separa as entradas antes). Por item, o
// valor é sempre o líquido (`valorLiquido`: bruto − desconto do item, #152), para fechar com o total pago;
// o que a nota cobrou além dos itens já está num item de acréscimo (#153), que fica fora dos produtos.

import { paraNumero } from './moeda';
import { valorLiquido } from './desconto';
import type { Transacao } from '../types';

export const SEM_FONTE = 'Sem conta';
export const SEM_ESTABELECIMENTO = 'Estabelecimento desconhecido';

export type Linha = { nome: string; valor: number };

export type Resumo = {
  total: number;
  compras: number;
  maiorCompra: Transacao | null;
  categorias: Linha[];
  semCategoria: number;
  fontes: Linha[];
  /** Ordenados por valor; `compras` = visitas. */
  estabelecimentos: (Linha & { compras: number })[];
};

const ordenar = (r: Map<string, number>): Linha[] =>
  Array.from(r, ([nome, valor]) => ({ nome, valor })).sort((a, b) => b.valor - a.valor);

const somar = (m: Map<string, number>, chave: string, valor: number) => m.set(chave, (m.get(chave) ?? 0) + valor);

export function resumir(transacoes: Transacao[]): Resumo {
  let total = 0;
  let semCategoria = 0;
  let maiorCompra: Transacao | null = null;
  const porCategoria = new Map<string, number>();
  const porFonte = new Map<string, number>();
  const porEstabelecimento = new Map<string, { valor: number; compras: number }>();

  for (const t of transacoes) {
    const valor = paraNumero(t.valorTotal);
    total += valor;
    if (!maiorCompra || valor > paraNumero(maiorCompra.valorTotal)) maiorCompra = t;
    somar(porFonte, t.agenteOrigem || SEM_FONTE, valor);
    const nomeEst = t.estabelecimento || SEM_ESTABELECIMENTO;
    const est = porEstabelecimento.get(nomeEst) ?? { valor: 0, compras: 0 };
    est.valor += valor;
    est.compras++;
    porEstabelecimento.set(nomeEst, est);
    for (const item of t.items ?? []) {
      if (item.categoria) somar(porCategoria, item.categoria, valorLiquido(item));
      else semCategoria += valorLiquido(item);
    }
  }

  return {
    total,
    compras: transacoes.length,
    maiorCompra,
    categorias: ordenar(porCategoria),
    semCategoria,
    fontes: ordenar(porFonte),
    estabelecimentos: Array.from(porEstabelecimento, ([nome, e]) => ({ nome, ...e })).sort((a, b) => b.valor - a.valor),
  };
}

/** Total das entradas do período e quanto entrou por categoria de entrada. */
export function resumirEntradas(entradas: Transacao[]): { total: number; categorias: Linha[]; semCategoria: number } {
  let total = 0;
  let semCategoria = 0;
  const porCategoria = new Map<string, number>();
  for (const t of entradas) {
    const valor = paraNumero(t.valorTotal);
    total += valor;
    if (t.categoriaEntrada) somar(porCategoria, t.categoriaEntrada, valor);
    else semCategoria += valor;
  }
  return { total, categorias: ordenar(porCategoria), semCategoria };
}

/**
 * Mais recente primeiro, por data e horário; no mesmo dia, os sem horário ficam depois dos que têm
 * ("2026-11-10" < "2026-11-1014:30"). Empate: o registrado por último primeiro.
 */
export const ordenarPorMomento = (lista: Transacao[]) =>
  [...lista].sort((a, b) => (b.dataEmissao + b.horaEmissao).localeCompare(a.dataEmissao + a.horaEmissao) || b.id - a.id);

/** Compras mais caras do período. */
export function maioresCompras(transacoes: Transacao[], n: number): Transacao[] {
  return [...transacoes].sort((a, b) => paraNumero(b.valorTotal) - paraNumero(a.valorTotal)).slice(0, n);
}

// ---------- Produtos ----------

export type PrecoPago = { data: string; hora: string; estabelecimento: string; valor: number };

export type Produto = {
  nome: string;
  un: string;
  /** Em quantas compras (notas) o produto aparece. */
  compras: number;
  quantidade: number;
  valor: number;
  /** Preço unitário pago em cada compra, da mais antiga para a mais recente. */
  precos: PrecoPago[];
};

/** Minúsculas, sem acento, sem pontuação e com espaços simples: "Leite Integral 1L" = "LEITE  INTEGRAL 1L". */
function chaveDescricao(texto: string): string {
  return texto
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, ' ')
    .trim();
}

/**
 * Agrupa os itens do período por produto. O código do item é do estabelecimento (não serve para
 * juntar lojas diferentes), então o produto é a descrição normalizada + a unidade (KG e UN do
 * mesmo nome não se misturam, senão o preço unitário não seria comparável).
 */
export function agruparProdutos(transacoes: Transacao[]): Produto[] {
  const porChave = new Map<string, Produto & { notas: Set<number> }>();
  const ordenadas = [...transacoes].sort((a, b) =>
    `${a.dataEmissao} ${a.horaEmissao}`.localeCompare(`${b.dataEmissao} ${b.horaEmissao}`),
  );

  for (const t of ordenadas) {
    for (const item of t.items ?? []) {
      const descricao = item.descricao.trim();
      // Acréscimo da nota (taxa de serviço, frete…; #153) não é produto: conta só nas categorias.
      if (!descricao || item.acrescimo) continue;
      const un = (item.un || '').trim().toUpperCase();
      const chave = `${chaveDescricao(descricao)}|${un}`;
      const qtd = paraNumero(item.qtd);
      const total = valorLiquido(item);
      // Preço pago por unidade: com desconto no item, o líquido dividido pela quantidade.
      const temDesconto = paraNumero(item.desconto) > 0;
      const unitario = (!temDesconto && paraNumero(item.vlUnit)) || (qtd > 0 ? total / qtd : 0);

      let p = porChave.get(chave);
      if (!p) {
        p = { nome: descricao, un, compras: 0, quantidade: 0, valor: 0, precos: [], notas: new Set() };
        porChave.set(chave, p);
      }
      // O nome mostrado é o da compra mais recente (já limpo pela IA, se categorizado).
      p.nome = descricao;
      p.quantidade += qtd;
      p.valor += total;
      if (!p.notas.has(t.id)) {
        p.notas.add(t.id);
        p.compras++;
      }
      if (unitario > 0) {
        p.precos.push({ data: t.dataEmissao, hora: t.horaEmissao, estabelecimento: t.estabelecimento || SEM_ESTABELECIMENTO, valor: unitario });
      }
    }
  }

  return Array.from(porChave.values(), ({ nome, un, compras, quantidade, valor, precos }) => ({ nome, un, compras, quantidade, valor, precos }));
}

/** Produtos que mais se repetem (aparecem em 2+ compras), por nº de compras e depois por valor. */
export function produtosRecorrentes(produtos: Produto[], n: number): Produto[] {
  return produtos
    .filter((p) => p.compras >= 2)
    .sort((a, b) => b.compras - a.compras || b.valor - a.valor)
    .slice(0, n);
}

/** Produtos com maior gasto somado no período. */
export function produtosMaiorGasto(produtos: Produto[], n: number): Produto[] {
  return [...produtos].sort((a, b) => b.valor - a.valor).slice(0, n);
}

export type VariacaoPreco = {
  produto: Produto;
  minimo: PrecoPago;
  maximo: PrecoPago;
  ultimo: PrecoPago;
  /** (máximo − mínimo) / mínimo. */
  variacao: number;
};

/** Produtos comprados mais de uma vez com preço unitário diferente, da maior variação para a menor. */
export function variacoesDePreco(produtos: Produto[], n: number): VariacaoPreco[] {
  const resultado: VariacaoPreco[] = [];
  for (const produto of produtos) {
    if (produto.precos.length < 2) continue;
    let minimo = produto.precos[0];
    let maximo = produto.precos[0];
    for (const preco of produto.precos) {
      if (preco.valor < minimo.valor) minimo = preco;
      if (preco.valor > maximo.valor) maximo = preco;
    }
    // Diferença menor que 1 centavo é arredondamento, não variação.
    if (maximo.valor - minimo.valor < 0.01) continue;
    resultado.push({
      produto,
      minimo,
      maximo,
      ultimo: produto.precos[produto.precos.length - 1],
      variacao: (maximo.valor - minimo.valor) / minimo.valor,
    });
  }
  return resultado.sort((a, b) => b.variacao - a.variacao).slice(0, n);
}

// ---------- Quando você gasta ----------

export type Fatia = {
  rotulo: string;
  curto: string;
  /** Para frases: "às sextas-feiras", "aos sábados" (só nos dias da semana). */
  frase?: string;
  total: number;
  compras: number;
};

const DIAS = [
  ['Segunda-feira', 'seg', 'às segundas-feiras'],
  ['Terça-feira', 'ter', 'às terças-feiras'],
  ['Quarta-feira', 'qua', 'às quartas-feiras'],
  ['Quinta-feira', 'qui', 'às quintas-feiras'],
  ['Sexta-feira', 'sex', 'às sextas-feiras'],
  ['Sábado', 'sáb', 'aos sábados'],
  ['Domingo', 'dom', 'aos domingos'],
] as const;

/** Gasto por dia da semana (de segunda a domingo), pela data de emissão. */
export function porDiaDaSemana(transacoes: Transacao[]): Fatia[] {
  const fatias: Fatia[] = DIAS.map(([rotulo, curto, frase]) => ({ rotulo, curto, frase, total: 0, compras: 0 }));
  for (const t of transacoes) {
    if (!t.dataEmissao) continue;
    const [a, m, d] = t.dataEmissao.split('-').map(Number);
    // getUTCDay: 0 = domingo; aqui 0 = segunda.
    const f = fatias[(new Date(Date.UTC(a, m - 1, d)).getUTCDay() + 6) % 7];
    f.total += paraNumero(t.valorTotal);
    f.compras++;
  }
  return fatias;
}

const FAIXAS = [
  { rotulo: 'Madrugada (0h–6h)', curto: 'madrugada', ate: 6 },
  { rotulo: 'Manhã (6h–12h)', curto: 'manhã', ate: 12 },
  { rotulo: 'Tarde (12h–18h)', curto: 'tarde', ate: 18 },
  { rotulo: 'Noite (18h–24h)', curto: 'noite', ate: 24 },
];

/** Gasto por faixa de horário; compras sem hora (ex.: lançamento manual) ficam de fora e são contadas. */
export function porFaixaDeHorario(transacoes: Transacao[]): { faixas: Fatia[]; semHorario: number } {
  const faixas: Fatia[] = FAIXAS.map(({ rotulo, curto }) => ({ rotulo, curto, total: 0, compras: 0 }));
  let semHorario = 0;
  for (const t of transacoes) {
    const hora = Number(t.horaEmissao?.slice(0, 2));
    if (!t.horaEmissao || !Number.isFinite(hora)) {
      semHorario++;
      continue;
    }
    const f = faixas[FAIXAS.findIndex((x) => hora < x.ate)];
    f.total += paraNumero(t.valorTotal);
    f.compras++;
  }
  return { faixas, semHorario };
}

// ---------- Gráficos ----------

export const SEM_CATEGORIA = 'Sem categoria';
export const OUTRAS = 'Outras';

/**
 * Partes de uma rosca por categoria ("Para onde foi o dinheiro", entradas): as `max` maiores e o resto
 * (outras categorias + itens sem categoria) somado em "Outras". `categorias` já vem ordenado.
 */
export function composicaoPorCategoria(categorias: Linha[], semCategoria: number, max = 6): Linha[] {
  const principais = categorias.slice(0, max);
  const resto = categorias.slice(max).reduce((s, c) => s + c.valor, 0) + semCategoria;
  return resto > 0.005 ? [...principais, { nome: OUTRAS, valor: resto }] : principais;
}

export type EntradasSaidasMes = { mes: string; entradas: number; saidas: number };

/** Entradas e saídas de cada mês pedido (pelo mês da transação; transferências ficam de fora). */
export function entradasSaidasPorMes(transacoes: Transacao[], meses: string[]): EntradasSaidasMes[] {
  const porMes = new Map(meses.map((mes) => [mes, { mes, entradas: 0, saidas: 0 }]));
  for (const t of transacoes) {
    const m = porMes.get(t.mesReferencia || t.dataEmissao.substring(0, 7));
    if (!m) continue;
    const tipo = t.tipo ?? 'saida';
    if (tipo === 'entrada') m.entradas += paraNumero(t.valorTotal);
    else if (tipo === 'saida') m.saidas += paraNumero(t.valorTotal);
  }
  return meses.map((mes) => porMes.get(mes)!);
}

export type GastoDia = { total: number; compras: Transacao[] };

/**
 * Gasto de cada dia de `mes` ("AAAA-MM"), pela data da compra, para o calendário. Recebe as
 * compras do período (que segue o mês de referência): as que têm data fora do mês, ou nenhuma
 * data, não cabem no calendário e são contadas em `fora`.
 */
export function gastoPorDia(compras: Transacao[], mes: string): { dias: Map<string, GastoDia>; fora: number } {
  const dias = new Map<string, GastoDia>();
  let fora = 0;
  for (const t of compras) {
    if (!t.dataEmissao.startsWith(mes)) {
      fora++;
      continue;
    }
    const d = dias.get(t.dataEmissao) ?? { total: 0, compras: [] };
    d.total += paraNumero(t.valorTotal);
    d.compras.push(t);
    dias.set(t.dataEmissao, d);
  }
  return { dias, fora };
}
