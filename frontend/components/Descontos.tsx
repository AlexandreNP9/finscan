"use client";

import { useId, useState } from 'react';

import CampoDinheiro from './CampoDinheiro';
import Botao, { Spinner } from './Botao';
import { centavosDe, modoDosDescontos, ratearDesconto, ratearEntre, valorLiquido, type ModoDesconto } from '../lib/desconto';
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

const MODOS: { valor: ModoDesconto; rotulo: string; dica: string }[] = [
  { valor: 'nota', rotulo: 'Da compra toda', dica: 'Dividido entre todos os itens, proporcional ao valor.' },
  { valor: 'itens', rotulo: 'De itens específicos', dica: 'Marque os itens: o desconto é dividido só entre eles.' },
  { valor: 'valores', rotulo: 'Valor por item', dica: 'Digite quanto de desconto teve cada item.' },
];

/**
 * Diz de onde veio o desconto da nota. A SEFAZ só informa o total, que chega rateado entre todos
 * os itens; mas às vezes ele é de um produto só (leve 3 pague 2, preço de clube). Três modos: da
 * compra toda (rateio entre todos), de itens específicos (rateio só entre os marcados; com um
 * marcado, vai tudo nele) e valor por item (à mão, para casos mistos). O total é fixo (o valor
 * pago não muda): só dá para confirmar quando a soma bate com ele. O item de acréscimo (#153) não
 * recebe desconto: não aparece aqui e volta sempre com "0,00".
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
  const prefixo = useId();
  const alvo = centavosDe(desconto);
  // Valor de cada item que pode receber desconto (o acréscimo entra como 0).
  const totais = itens.map((i) => (i.acrescimo ? 0 : centavosDe(i.vlTotal)));

  const [inicial] = useState(() => modoDosDescontos(totais, itens.map((i) => (i.acrescimo ? 0 : centavosDe(i.desconto))), alvo));
  const [modo, setModo] = useState<ModoDesconto>(inicial.modo);
  const [marcados, setMarcados] = useState<boolean[]>(inicial.marcados);
  const [valores, setValores] = useState(() => itens.map((i) => (!i.acrescimo && centavosDe(i.desconto) ? i.desconto : '')));

  const centavos =
    modo === 'nota' ? ratearDesconto(totais, alvo)
    : modo === 'itens' ? ratearEntre(totais, marcados, alvo)
    : valores.map((v, k) => (itens[k].acrescimo ? 0 : centavosDe(v)));
  const distribuido = centavos.reduce((s, c) => s + c, 0);
  const falta = alvo - distribuido;
  const excedidos = itens.map((i, k) => centavos[k] > totais[k]);
  const nenhumMarcado = modo === 'itens' && !marcados.some((m, k) => m && totais[k] > 0);
  const valido = falta === 0 && !excedidos.some(Boolean) && !nenhumMarcado;

  const trocarModo = (novo: ModoDesconto) => {
    // "Valor por item" parte da divisão que estava na tela, para só ajustar.
    if (novo === 'valores' && modo !== 'valores') setValores(centavos.map((c) => (c ? centavosParaBR(c) : '')));
    setModo(novo);
  };
  const mudar = (k: number, valor: string) => setValores((atuais) => atuais.map((v, j) => (j === k ? valor : v)));
  const marcar = (k: number, marcado: boolean) => setMarcados((atuais) => atuais.map((m, j) => (j === k ? marcado : m)));

  let situacao: string;
  if (nenhumMarcado) situacao = 'Marque o item (ou os itens) que tiveram o desconto.';
  else if (falta === 0) situacao = `Desconto todo distribuído (${formatarBRL(desconto)}).`;
  else if (modo === 'itens') situacao = `O desconto (${formatarBRL(desconto)}) é maior que a soma dos itens marcados.`;
  else if (falta > 0) situacao = `Falta distribuir ${formatarBRL(falta / 100)} de ${formatarBRL(desconto)}.`;
  else situacao = `Passou ${formatarBRL(-falta / 100)} do desconto da nota (${formatarBRL(desconto)}).`;

  return (
    <div className="rounded-lg border border-linha-forte bg-superficie p-3 sm:p-4">
      <fieldset>
        <legend className="text-[15px] font-semibold">De onde foi o desconto?</legend>
        <p className="mt-0.5 text-[13px] text-texto-3">
          A nota informa só o desconto total ({formatarBRL(desconto)}). Ele foi da compra toda ou de algum produto (ex.: leve 3 pague 2)? É o valor com desconto que entra nas análises.
        </p>
        <div className="mt-3 flex flex-wrap gap-2">
          {MODOS.map((m) => (
            <label
              key={m.valor}
              className={`flex min-h-11 cursor-pointer items-center gap-2 rounded-lg border px-3 text-[14px] ${modo === m.valor ? 'border-acao bg-acao/[0.06] font-semibold' : 'border-linha-forte'}`}
            >
              <input
                type="radio"
                name={`${prefixo}-modo`}
                value={m.valor}
                checked={modo === m.valor}
                onChange={() => trocarModo(m.valor)}
                disabled={salvando}
                className="accent-acao"
              />
              {m.rotulo}
            </label>
          ))}
        </div>
        <p className="mt-2 text-[13px] text-texto-3">{MODOS.find((m) => m.valor === modo)?.dica}</p>
      </fieldset>

      <ul className="mt-2 divide-y divide-linha">
        {itens.map((item, k) => !item.acrescimo && (
          <li key={k} className="flex items-center gap-3 py-2">
            {modo === 'itens' && (
              <input
                type="checkbox"
                id={`${prefixo}-item-${k}`}
                checked={marcados[k]}
                onChange={(e) => marcar(k, e.target.checked)}
                disabled={salvando}
                className="size-5 shrink-0 accent-acao"
              />
            )}
            <div className="min-w-0 flex-1">
              {modo === 'nota'
                ? <span className="block text-[14px] break-words">{item.descricao}</span>
                : <label htmlFor={`${prefixo}-item-${k}`} className="block text-[14px] break-words">{item.descricao}</label>}
              <span className="block text-[13px] text-texto-3 tabular-nums">
                {formatarBRL(item.vlTotal)} → {formatarBRL(Math.max(0, totais[k] - centavos[k]) / 100)}
                {modo !== 'valores' && centavos[k] > 0 && <span className="text-sucesso"> (− {formatarBRL(centavos[k] / 100)})</span>}
              </span>
              {excedidos[k] && <span role="alert" className="block text-[13px] text-erro">Maior que o valor do item.</span>}
            </div>
            {modo === 'valores' && (
              <CampoDinheiro
                id={`${prefixo}-item-${k}`}
                valor={valores[k]}
                aoMudar={(v) => mudar(k, v)}
                aria-invalid={excedidos[k]}
                className={`w-28 min-h-11 rounded-lg border bg-superficie px-3 text-right text-[15px] outline-none focus:border-acao ${excedidos[k] ? 'border-erro' : 'border-linha-forte'}`}
              />
            )}
          </li>
        ))}
      </ul>

      <p aria-live="polite" className={`mt-2 text-[14px] tabular-nums ${valido ? 'text-sucesso' : 'text-alerta'}`}>{situacao}</p>

      <div className="mt-3 flex flex-wrap gap-2">
        <Botao onClick={() => aoConfirmar(centavos.map((c) => centavosParaBR(c)))} disabled={!valido || salvando}>
          {salvando ? <><Spinner /> Salvando…</> : rotuloConfirmar}
        </Botao>
        <Botao variante="discreto" onClick={aoCancelar} disabled={salvando}>Cancelar</Botao>
      </div>
    </div>
  );
}
