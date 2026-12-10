"use client";

import { useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import LinkPainel from './LinkPainel';
import { buscarApi } from '../lib/cliente';
import { useContexto } from '../lib/contexto-cliente';

/** Disparado por /grupos ao recarregar a lista (detail = total de pedidos de permissão a responder). */
export const EVENTO_PEDIDOS_ALTERADOS = 'finscan:pedidos-alterados';

/** Disparado por /conta ao salvar o nome (detail = nome novo), para o menu atualizar sem recarregar. */
export const EVENTO_NOME_ALTERADO = 'finscan:nome-alterado';

/** Inicial do usuário que abre um menu com os ajustes (minha conta, categorias, grupos) e o "Sair". */
export default function MenuUsuario() {
  const [nome, setNome] = useState('');
  const [aberto, setAberto] = useState(false);
  const [saindo, setSaindo] = useState(false);
  const ref = useRef<HTMLDivElement>(null);
  // Pedidos de permissão esperando resposta do usuário como dono(a) de algum grupo (#134).
  const doContexto = useContexto()?.pedidosParaResponder ?? 0;
  const [atualizado, setAtualizado] = useState<number | null>(null);
  const pedidos = atualizado ?? doContexto;

  useEffect(() => {
    buscarApi('/api/auth/sessao')
      .then((res) => res.json())
      .then((data) => data.sucesso && setNome(data.usuario.nome))
      .catch(() => {});
    const aoAlterar = (e: Event) => setNome((e as CustomEvent<string>).detail);
    const aoMudarPedidos = (e: Event) => setAtualizado((e as CustomEvent<number>).detail);
    window.addEventListener(EVENTO_NOME_ALTERADO, aoAlterar);
    window.addEventListener(EVENTO_PEDIDOS_ALTERADOS, aoMudarPedidos);
    return () => {
      window.removeEventListener(EVENTO_NOME_ALTERADO, aoAlterar);
      window.removeEventListener(EVENTO_PEDIDOS_ALTERADOS, aoMudarPedidos);
    };
  }, []);

  useEffect(() => {
    if (!aberto) return;
    const fecharFora = (e: MouseEvent) => {
      if (ref.current && !ref.current.contains(e.target as Node)) setAberto(false);
    };
    const fecharEsc = (e: KeyboardEvent) => e.key === 'Escape' && setAberto(false);
    document.addEventListener('mousedown', fecharFora);
    document.addEventListener('keydown', fecharEsc);
    return () => {
      document.removeEventListener('mousedown', fecharFora);
      document.removeEventListener('keydown', fecharEsc);
    };
  }, [aberto]);

  const sair = async () => {
    setSaindo(true);
    try {
      await fetch('/api/auth/logout', { method: 'POST' });
    } finally {
      window.location.replace('/login');
    }
  };

  const item = 'flex items-center w-full min-h-11 px-4 text-[15px] text-left text-texto hover:bg-fundo';

  return (
    <div ref={ref} className="relative">
      <button
        type="button"
        onClick={() => setAberto(!aberto)}
        aria-haspopup="menu"
        aria-expanded={aberto}
        aria-label={pedidos > 0 ? `Menu da conta (${pedidos} ${pedidos === 1 ? 'pedido de permissão' : 'pedidos de permissão'})` : 'Menu da conta'}
        className="relative w-10 h-10 rounded-full bg-texto text-white text-[14px] font-semibold flex items-center justify-center hover:opacity-90"
      >
        {nome ? nome.charAt(0).toUpperCase() : ''}
        {pedidos > 0 && <span aria-hidden className="absolute -top-0.5 -right-0.5 w-3 h-3 rounded-full bg-acao ring-2 ring-superficie" />}
      </button>

      {aberto && (
        <div role="menu" className="absolute right-0 top-12 z-40 w-60 rounded-lg border border-linha bg-superficie py-1 shadow-sm">
          <p className="px-4 py-2 text-[13px] text-texto-3 truncate" title={nome}>{nome || '…'}</p>
          <div className="border-t border-linha my-1" />
          {/* No desktop "Análises" já está na navegação do topo; no celular, só aqui e na visão geral. */}
          <LinkPainel role="menuitem" href="/analises" className={`${item} md:hidden`} onClick={() => setAberto(false)}>Análises</LinkPainel>
          <Link role="menuitem" href="/conta" className={item} onClick={() => setAberto(false)}>Minha conta</Link>
          <Link role="menuitem" href="/categorias" className={item} onClick={() => setAberto(false)}>Categorias</Link>
          <Link role="menuitem" href="/grupos" className={`${item} justify-between`} onClick={() => setAberto(false)}>
            Grupos
            {pedidos > 0 && (
              <span className="rounded-full bg-acao px-2 py-0.5 text-[12px] font-semibold text-white tabular-nums">
                {pedidos} {pedidos === 1 ? 'pedido' : 'pedidos'}
              </span>
            )}
          </Link>
          <div className="border-t border-linha my-1" />
          <button role="menuitem" type="button" onClick={sair} disabled={saindo} className={`${item} text-erro disabled:opacity-50`}>
            {saindo ? 'Saindo…' : 'Sair'}
          </button>
        </div>
      )}
    </div>
  );
}
