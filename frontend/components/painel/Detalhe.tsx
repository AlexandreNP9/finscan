"use client";

import { useEffect } from 'react';
import { formatarBRL } from '../../lib/moeda';
import { CloseIcon } from '../icons';

export type LinhaDetalhe = { chave: string; titulo: string; subtitulo: string; valor: number };

/** Diálogo com uma lista de valores (detalhe de uma categoria, compras de um dia…). Fecha com Esc ou clique fora. */
export default function Detalhe({ titulo, subtitulo, linhas, aoFechar }: { titulo: string; subtitulo: string; linhas: LinhaDetalhe[]; aoFechar: () => void }) {
  useEffect(() => {
    const fechar = (e: KeyboardEvent) => e.key === 'Escape' && aoFechar();
    document.addEventListener('keydown', fechar);
    return () => document.removeEventListener('keydown', fechar);
  }, [aoFechar]);

  return (
    <div className="fixed inset-0 z-50 flex items-end md:items-center justify-center bg-black/40 md:p-4" onClick={aoFechar}>
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="titulo-detalhe"
        onClick={(e) => e.stopPropagation()}
        className="w-full md:max-w-xl max-h-[85vh] flex flex-col bg-superficie rounded-t-xl md:rounded-xl shadow-sm"
      >
        <div className="flex items-start justify-between gap-4 px-5 pt-5 pb-3 border-b border-linha">
          <div>
            <h2 id="titulo-detalhe" className="text-[17px] font-semibold first-letter:uppercase">{titulo}</h2>
            <p className="text-[14px] text-texto-3">{subtitulo}</p>
          </div>
          <button
            type="button"
            onClick={aoFechar}
            aria-label="Fechar"
            className="w-10 h-10 -mr-2 flex items-center justify-center rounded-lg text-texto-3 hover:bg-black/5"
          >
            <CloseIcon />
          </button>
        </div>
        <ul className="overflow-y-auto divide-y divide-linha px-5" style={{ paddingBottom: 'env(safe-area-inset-bottom)' }}>
          {linhas.map((l) => (
            <li key={l.chave} className="py-3 flex items-baseline justify-between gap-4">
              <span className="min-w-0">
                <span className="block text-[15px] truncate">{l.titulo}</span>
                <span className="block text-[13px] text-texto-3 truncate">{l.subtitulo}</span>
              </span>
              <span className="valor text-[15px]">{formatarBRL(l.valor)}</span>
            </li>
          ))}
        </ul>
      </div>
    </div>
  );
}
