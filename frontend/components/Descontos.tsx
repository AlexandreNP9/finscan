"use client";

import { useState } from 'react';

import CampoDinheiro from './CampoDinheiro';
import Botao, { Spinner } from './Botao';
import { centavosDe, ratearDesconto, valorLiquido } from '../lib/desconto';
import { centavosParaBR, formatarBRL } from '../lib/moeda';

/** Valor do item: o líquido, com o bruto riscado embaixo quando houve desconto (#152). */
export function ValorItem({ item }: { item: { vlTotal: string; desconto?: string } }) {
  if (centavosDe(item.desconto) === 0) return <>{formatarBRL(item.vlTotal)}</>;
  return (
    <>
      {formatarBRL(valorLiquido(item))}
      <span className="block text-[12px] font-normal text-texto-3 line-through" aria-label={`sem desconto ${formatarBRL(item.vlTotal)}`}>
        {formatarBRL(item.vlTotal)}
      </span>
    </>
  );
}

/** Marca o item com o que a nota cobrou além dos itens (taxa de serviço, frete…; #153). */
export function SeloAcrescimo() {
  return (
    <span className="ml-1.5 inline-block rounded bg-black/[0.06] px-1.5 py-0.5 align-middle text-[12px] font-medium text-texto-2">
      acréscimo da nota
    </span>
  );
}

type ItemComDesconto = { descricao: string; vlTotal: string; desconto: string; acrescimo?: boolean };

/**
 * Distribui o desconto da nota entre os itens. A SEFAZ só informa o total, que chega rateado
 * proporcionalmente; aqui o usuário corrige (ex.: os R$ 149,99 eram todos do pote). O total é
 * fixo (o valor pago não muda): só dá para confirmar quando a soma dos itens bate com ele. O item de
 * acréscimo (#153) não recebe desconto: não aparece aqui e volta sempre com "0,00".
 */
export function EditorDescontos({
  itens,
  desconto,
  aoConfirmar,
  aoCancelar,
  salvando = false,
  rotuloConfirmar = 'Aplicar descontos',
}: {
  itens: ItemComDesconto[];
  /** Desconto total da compra ("144,00"). */
  desconto: string;
  /** Desconto de cada item, na ordem de `itens` ("6,83"; o de acréscimo, "0,00"). */
  aoConfirmar: (descontos: string[]) => void;
  aoCancelar: () => void;
  salvando?: boolean;
  rotuloConfirmar?: string;
}) {
  const [valores, setValores] = useState(() => itens.map((i) => (centavosDe(i.desconto) ? i.desconto : '')));

  const alvo = centavosDe(desconto);
  const centavos = valores.map((v) => centavosDe(v));
  const distribuido = centavos.reduce((s, c) => s + c, 0);
  const falta = alvo - distribuido;
  const excedidos = itens.map((i, k) => centavos[k] > centavosDe(i.vlTotal));
  const valido = falta === 0 && !excedidos.some(Boolean);

  const ratear = () =>
    setValores(ratearDesconto(itens.map((i) => (i.acrescimo ? 0 : centavosDe(i.vlTotal))), alvo).map((c) => (c ? centavosParaBR(c) : '')));
  const mudar = (k: number, valor: string) => setValores((atuais) => atuais.map((v, j) => (j === k ? valor : v)));

  return (
    <div className="rounded-lg border border-linha-forte bg-superficie p-3 sm:p-4">
      <p className="text-[15px] font-semibold">Desconto por item</p>
      <p className="mt-0.5 text-[13px] text-texto-3">
        A nota informa só o desconto total ({formatarBRL(desconto)}). Indique de quais itens ele foi: é o valor com desconto que entra nas análises.
      </p>

      <ul className="mt-3 divide-y divide-linha">
        {itens.map((item, k) => !item.acrescimo && (
          <li key={k} className="flex items-center gap-3 py-2">
            <div className="min-w-0 flex-1">
              <label htmlFor={`desconto-item-${k}`} className="block text-[14px] break-words">{item.descricao}</label>
              <span className="block text-[13px] text-texto-3 tabular-nums">
                {formatarBRL(item.vlTotal)} → {formatarBRL(Math.max(0, centavosDe(item.vlTotal) - centavos[k]) / 100)}
              </span>
              {excedidos[k] && <span role="alert" className="block text-[13px] text-erro">Maior que o valor do item.</span>}
            </div>
            <CampoDinheiro
              id={`desconto-item-${k}`}
              valor={valores[k]}
              aoMudar={(v) => mudar(k, v)}
              aria-invalid={excedidos[k]}
              className={`w-28 min-h-11 rounded-lg border bg-superficie px-3 text-right text-[15px] outline-none focus:border-acao ${excedidos[k] ? 'border-erro' : 'border-linha-forte'}`}
            />
          </li>
        ))}
      </ul>

      <p aria-live="polite" className={`mt-2 text-[14px] tabular-nums ${falta === 0 ? 'text-sucesso' : 'text-alerta'}`}>
        {falta === 0
          ? `Desconto todo distribuído (${formatarBRL(desconto)}).`
          : falta > 0
            ? `Falta distribuir ${formatarBRL(falta / 100)} de ${formatarBRL(desconto)}.`
            : `Passou ${formatarBRL(-falta / 100)} do desconto da nota (${formatarBRL(desconto)}).`}
      </p>

      <div className="mt-3 flex flex-wrap gap-2">
        <Botao onClick={() => aoConfirmar(valores.map((v, k) => centavosParaBR(itens[k].acrescimo ? 0 : centavosDe(v))))} disabled={!valido || salvando}>
          {salvando ? <><Spinner /> Salvando…</> : rotuloConfirmar}
        </Botao>
        <Botao variante="secundario" onClick={ratear} disabled={salvando}>Ratear proporcionalmente</Botao>
        <Botao variante="discreto" onClick={aoCancelar} disabled={salvando}>Cancelar</Botao>
      </div>
    </div>
  );
}
