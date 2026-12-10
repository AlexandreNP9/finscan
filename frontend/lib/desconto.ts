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
  const soma = totaisItens.reduce((s, v) => s + v, 0);
  return Math.max(0, soma - valorPago);
}

/**
 * Itens lidos da página da SEFAZ (sem desconto) → com o desconto da nota rateado entre eles.
 * Devolve também o desconto total ("12,34"). Usado pelos dois parsers (/api/sefaz e /api/sefaz-html).
 */
export function distribuirDescontoDaNota<T extends { vlTotal: string }>(
  itens: T[],
  valorPago: string,
  descontoInformado: string,
): { itens: (T & { desconto: string })[]; desconto: string } {
  const totais = itens.map((i) => centavosDe(i.vlTotal));
  const desconto = descontoDaNota(totais, centavosDe(valorPago), centavosDe(descontoInformado));
  const partes = ratearDesconto(totais, desconto);
  const reparte = partes.reduce((s, p) => s + p, 0);
  return { itens: itens.map((i, k) => ({ ...i, desconto: centavosParaBR(partes[k]) })), desconto: centavosParaBR(reparte) };
}
