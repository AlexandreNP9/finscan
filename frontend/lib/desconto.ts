// Descontos da compra (#152). Cada item guarda o seu desconto; o valor que conta nas análises é o
// líquido (`vlTotal − desconto`). A página da SEFAZ só mostra o desconto total da nota, então ele é
// rateado entre os itens, proporcionalmente ao valor de cada um. Tudo em centavos inteiros, para a
// soma dos descontos dos itens bater exatamente com o da nota. Usado no cliente e no repositório.

import { centavosParaBR, paraNumero } from './moeda';

/** "1234,50" → 123450 (aceita também "1.234,50"; vazio = 0). */
export const centavosDe = (valor: string | null | undefined): number => Math.round(paraNumero(valor) * 100);

/**
 * Divide `desconto` (centavos) entre itens de valores `totais` (centavos), proporcionalmente, pelo
 * método do maior resto: cada item recebe a parte inteira e os centavos que sobram vão, um a um,
 * para as maiores frações (empate: o item que vem primeiro). Nenhum item recebe mais que o próprio
 * valor; desconto maior que a soma dos itens é limitado a ela.
 */
export function ratearDesconto(totais: number[], desconto: number): number[] {
  const soma = totais.reduce((s, v) => s + Math.max(0, v), 0);
  const alvo = Math.min(Math.max(0, desconto), soma);
  if (alvo === 0 || soma === 0) return totais.map(() => 0);

  const partes = totais.map((v, indice) => {
    const exato = (Math.max(0, v) * alvo) / soma;
    return { indice, inteiro: Math.floor(exato), fracao: exato - Math.floor(exato) };
  });
  let sobra = alvo - partes.reduce((s, p) => s + p.inteiro, 0);
  const resultado = partes.map((p) => p.inteiro);
  for (const p of [...partes].sort((a, b) => b.fracao - a.fracao || a.indice - b.indice)) {
    if (sobra === 0) break;
    if (resultado[p.indice] < totais[p.indice]) {
      resultado[p.indice]++;
      sobra--;
    }
  }
  return resultado;
}

/** Como o desconto foi dividido: da nota toda (rateio entre todos), de itens específicos ou à mão. */
export type ModoDesconto = 'nota' | 'itens' | 'valores';

/** Rateia `desconto` (centavos) só entre os itens marcados; os outros ficam com 0. */
export function ratearEntre(totais: number[], marcados: boolean[], desconto: number): number[] {
  return ratearDesconto(totais.map((v, k) => (marcados[k] ? v : 0)), desconto);
}

const iguais = (a: number[], b: number[]) => a.length === b.length && a.every((v, k) => v === b[k]);

/**
 * Deduz o modo a partir dos descontos atuais dos itens (centavos), para o editor reabrir como foi
 * deixado: igual ao rateio entre todos → 'nota'; só alguns itens com desconto, rateado entre eles →
 * 'itens' (com esses marcados); qualquer outra divisão → 'valores'. `totais` com 0 nos itens que
 * não entram (acréscimo).
 */
export function modoDosDescontos(totais: number[], descontos: number[], alvo: number): { modo: ModoDesconto; marcados: boolean[] } {
  const marcados = descontos.map((d) => d > 0);
  if (alvo > 0 && iguais(descontos, ratearDesconto(totais, alvo))) return { modo: 'nota', marcados };
  if (marcados.some(Boolean) && iguais(descontos, ratearEntre(totais, marcados, alvo))) return { modo: 'itens', marcados };
  return { modo: 'valores', marcados };
}

/** Valor do item depois do desconto, em reais (o que entra nas análises). */
export function valorLiquido(item: { vlTotal: string; desconto?: string }): number {
  return (centavosDe(item.vlTotal) - centavosDe(item.desconto)) / 100;
}

/**
 * Desconto da nota lida da SEFAZ, em centavos: o informado ("Descontos R$"); se a página não
 * trouxer, a diferença entre a soma dos itens e o valor pago (os itens vêm sem desconto).
 */
export function descontoDaNota(totaisItens: number[], valorPago: number, informado: number): number {
  if (informado > 0) return informado;
  if (valorPago <= 0) return 0; // página sem o valor pago: não dá para deduzir
  const soma = totaisItens.reduce((s, v) => s + v, 0);
  return Math.max(0, soma - valorPago);
}

/**
 * Itens lidos da página da SEFAZ (sem desconto) → com o desconto da nota rateado entre eles e, se
 * a nota cobrou mais que a soma dos itens menos o desconto, um item de acréscimo no fim (#153).
 * Devolve também o desconto e o acréscimo totais ("12,34"). `rotulos` são os rótulos dos totais da
 * página (dão nome ao acréscimo). Usado pelos dois parsers (/api/sefaz e /api/sefaz-html).
 */
export function distribuirDescontoDaNota<T extends { id: number; vlTotal: string }>(
  itens: T[],
  valorPago: string,
  descontoInformado: string,
  rotulos: string[] = [],
): { itens: (T & { desconto: string })[]; desconto: string; acrescimo: string } {
  const totais = itens.map((i) => centavosDe(i.vlTotal));
  const pago = centavosDe(valorPago);
  const desconto = descontoDaNota(totais, pago, centavosDe(descontoInformado));
  const partes = ratearDesconto(totais, desconto);
  const reparte = partes.reduce((s, p) => s + p, 0);
  const comDesconto = itens.map((i, k) => ({ ...i, desconto: centavosParaBR(partes[k]) }));
  // Sem valor pago (página sem o total) não há como saber o acréscimo.
  const acrescimo = pago > 0 && itens.length > 0 ? acrescimoDaNota(totais, pago, reparte) : 0;
  if (acrescimo > 0) {
    const id = Math.max(...itens.map((i) => i.id)) + 1;
    comDesconto.push({ ...comDesconto[0], ...itemDeAcrescimo(acrescimo, descricaoDoAcrescimo(rotulos)), id });
  }
  return { itens: comDesconto, desconto: centavosParaBR(reparte), acrescimo: centavosParaBR(acrescimo) };
}

// ---------------------------------------------------------------------------------------------
// Acréscimos da nota (#153): taxa de serviço, frete, couvert… A nota cobra mais que a soma dos
// itens (já com desconto) e a diferença não está em nenhum item. Ela vira um item à parte
// (`acrescimo: true`, sem código e sem categoria), que o usuário categoriza como quiser: assim a
// soma dos itens nas análises bate com o valor pago. O item de acréscimo fica fora das análises de
// produto (não é um produto) e não recebe desconto.

/** Descrição do item de acréscimo quando a página não diz de que é. */
export const DESCRICAO_ACRESCIMO = 'Acréscimos da nota';

/** Acréscimo da nota, em centavos: o que o valor pago passa da soma dos itens menos o desconto. */
export function acrescimoDaNota(totaisItens: number[], valorPago: number, desconto: number): number {
  const soma = totaisItens.reduce((s, v) => s + v, 0);
  return Math.max(0, valorPago - (soma - desconto));
}

/** Item sintético com o acréscimo da nota (valor em centavos). */
export function itemDeAcrescimo(centavos: number, descricao = DESCRICAO_ACRESCIMO) {
  const valor = centavosParaBR(centavos);
  return { codigo: '', descricao, qtd: '1', un: 'UN', vlUnit: valor, vlTotal: valor, desconto: '0,00', categoria: '', acrescimo: true };
}

/** Rótulos dos totais da página da SEFAZ que indicam acréscimo (o valor vem da diferença). */
const ROTULO_ACRESCIMO = /acr[eé]scimo|outras despesas|frete|seguro|servi[cç]o|couvert|entrega|gorjeta/i;

/**
 * Descrição do item de acréscimo a partir dos rótulos dos totais da nota ("Taxa de serviço R$:" →
 * "Taxa de serviço"). Com nenhum ou mais de um rótulo de acréscimo, a descrição genérica.
 */
export function descricaoDoAcrescimo(rotulos: string[]): string {
  const achados = rotulos
    .map((r) => r.replace(/\(?R\$\)?\s*:?\s*$/i, '').replace(/:\s*$/, '').replace(/\s+/g, ' ').trim())
    .filter((r) => r && ROTULO_ACRESCIMO.test(r));
  return achados.length === 1 ? achados[0] : DESCRICAO_ACRESCIMO;
}
