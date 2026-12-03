"use client";

import { useCallback, useEffect, useState } from 'react';
import Link from 'next/link';
import { buscarApi } from '../lib/cliente';
import { centavosComSinalParaBR, formatarBRL, formatarData, paraCentavosComSinal, paraNumero } from '../lib/moeda';
import { EVENTO_LISTA_SALVA } from './PaginaLista';
import Botao, { Spinner } from './Botao';
import type { SaldoConta } from '../types';
import { useHoje } from '../lib/relogio';
import { PedirSeFaltouPermissao } from './PedirPermissao';
import CampoDinheiro from './CampoDinheiro';

const campo = 'min-h-11 rounded-lg border border-linha-forte bg-superficie px-3 text-[15px] outline-none focus:border-acao';

/** "R$ 1.234,50" ou "−R$ 120,00" para saldo negativo (aceita o formato da API ou número). */
export const formatarSaldo = (saldo: string | number) => {
  const n = typeof saldo === 'number' ? saldo : paraNumero(saldo);
  return n < 0 ? `−${formatarBRL(-n)}` : formatarBRL(n);
};

/** Saldo atual de cada conta, com "Ajustar saldo" (valor ao fim de um dia, ex.: do extrato). Usado em /agentes. */
export default function SaldosContas() {
  const [saldos, setSaldos] = useState<SaldoConta[] | null>(null);
  const [erro, setErro] = useState('');
  const [ajustando, setAjustando] = useState<string | null>(null);

  const carregar = useCallback(() => {
    buscarApi('/api/agentes/saldos')
      .then((res) => res.json())
      .then((d) => {
        if (d.sucesso) { setSaldos(d.saldos); setErro(''); }
        else setErro(d.erro || 'Não foi possível calcular os saldos.');
      })
      .catch(() => setErro('Erro de conexão.'));
  }, []);

  useEffect(() => {
    carregar();
    // A lista de contas mudou (salva logo abaixo): contas novas ou removidas.
    const aoSalvarLista = (e: Event) => (e as CustomEvent<string>).detail === 'agentes' && carregar();
    window.addEventListener(EVENTO_LISTA_SALVA, aoSalvarLista);
    return () => window.removeEventListener(EVENTO_LISTA_SALVA, aoSalvarLista);
  }, [carregar]);

  if (erro) return <p role="alert" className="mt-6 text-[14px] text-erro">{erro}</p>;
  if (!saldos || saldos.length === 0) return null;

  return (
    <section aria-labelledby="titulo-saldos" className="mt-6">
      <div className="flex flex-wrap items-baseline justify-between gap-x-4">
        <h2 id="titulo-saldos" className="text-[15px] font-semibold">Saldos</h2>
        {saldos.length >= 2 && (
          <Link href="/nova-transferencia" className="text-[14px] font-medium text-acao hover:underline underline-offset-2">
            Transferir entre contas
          </Link>
        )}
      </div>
      <ul className="mt-2 divide-y divide-linha border-y border-linha">
        {saldos.map((s) => (
          <li key={s.nome} className="py-3">
            <div className="flex items-baseline justify-between gap-3">
              <span className="min-w-0">
                <span className="block text-[15px] truncate">{s.nome}</span>
                <span className="block text-[13px] text-texto-3">
                  {s.saldoInformado ? `Saldo informado em ${formatarData(s.referencia)} + movimentações depois` : 'Saldo não informado: só as movimentações registradas'}
                </span>
              </span>
              <span className={`valor text-[15px] font-semibold ${paraNumero(s.saldo) < 0 ? 'text-erro' : s.saldoInformado ? '' : 'text-texto-3'}`}>
                {formatarSaldo(s.saldo)}
              </span>
            </div>
            {ajustando === s.nome ? (
              <AjustarSaldo
                conta={s}
                aoCancelar={() => setAjustando(null)}
                aoSalvar={() => { setAjustando(null); carregar(); }}
              />
            ) : (
              <div className="mt-1 flex flex-wrap gap-x-4">
                <button
                  type="button"
                  onClick={() => setAjustando(s.nome)}
                  className="min-h-9 text-[14px] text-acao hover:underline underline-offset-2"
                >
                  {s.saldoInformado ? 'Ajustar saldo' : 'Informar saldo'}
                </button>
                <Link
                  href={`/historico?conta=${encodeURIComponent(s.nome)}`}
                  className="inline-flex items-center min-h-9 text-[14px] text-acao hover:underline underline-offset-2"
                >
                  Ver extrato
                </Link>
              </div>
            )}
          </li>
        ))}
      </ul>
    </section>
  );
}

function AjustarSaldo({ conta, aoCancelar, aoSalvar }: { conta: SaldoConta; aoCancelar: () => void; aoSalvar: () => void }) {
  const dataDeHoje = useHoje();
  const [dataEscolhida, setData] = useState<string | null>(null);
  const data = dataEscolhida ?? dataDeHoje;
  const [valor, setValor] = useState('');
  const [salvando, setSalvando] = useState(false);
  const [erro, setErro] = useState('');
  const id = (nome: string) => `${nome}-${conta.nome}`;

  const salvar = async () => {
    // Vazio é zero: o campo já mostra 0,00.
    const centavos = paraCentavosComSinal(valor || '0');
    if (centavos === null) { setErro('Saldo inválido.'); return; }
    if (!data) { setErro('Informe a data.'); return; }
    setSalvando(true);
    setErro('');
    try {
      const res = await buscarApi('/api/agentes/saldo', {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ nome: conta.nome, saldo: centavosComSinalParaBR(centavos), data }),
      });
      if (res.ok) { aoSalvar(); return; }
      const d = await res.json().catch(() => null);
      setErro(d?.erro || 'Não foi possível salvar o saldo.');
    } catch {
      setErro('Erro de conexão.');
    }
    setSalvando(false);
  };

  return (
    <div className="mt-2 rounded-lg bg-black/[0.03] p-3">
      <div className="flex flex-wrap items-end gap-x-3 gap-y-2">
        <div>
          <label htmlFor={id('saldo')} className="block text-[13px] text-texto-3">Saldo (R$)</label>
          <div className="mt-1">
            <CampoDinheiro
              id={id('saldo')}
              valor={valor}
              aoMudar={(v) => { setValor(v); setErro(''); }}
              permitirNegativo
              className={`${campo} w-36`}
            />
          </div>
        </div>
        <div>
          <label htmlFor={id('data')} className="block text-[13px] text-texto-3">No fim do dia</label>
          <input id={id('data')} type="date" value={data} onChange={(e) => setData(e.target.value)} className={`${campo} mt-1`} />
        </div>
        <Botao onClick={salvar} disabled={salvando}>{salvando ? <><Spinner /> Salvando…</> : 'Salvar'}</Botao>
        <Botao variante="secundario" onClick={aoCancelar} disabled={salvando}>Cancelar</Botao>
      </div>
      <p className="mt-2 text-[13px] text-texto-3">Copie do extrato. As movimentações registradas depois desse dia passam a alterar o saldo.</p>
      {erro && <p role="alert" className="mt-1 text-[13px] text-erro">{erro}</p>}
      <PedirSeFaltouPermissao mensagem={erro} />
    </div>
  );
}
