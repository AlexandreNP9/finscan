"use client";

import { useEffect, useRef, useState, type ReactNode } from 'react';
import Link from 'next/link';
import { CameraIcon, CloseIcon, EntradaIcon, PencilIcon, PlusIcon, TransferirIcon } from './icons';
import { classeBotao } from './Botao';

type Opcao = { href: string; titulo: string; descricao: string; icone: ReactNode };

/** Tudo o que dá para registrar, num lugar só (header no desktop, "+" da barra inferior no celular). */
export const OPCOES_REGISTRAR: Opcao[] = [
  { href: '/nova-transacao', titulo: 'Compra com nota fiscal', descricao: 'Escaneie o QR Code da NFC-e', icone: <CameraIcon /> },
  { href: '/novo-gasto', titulo: 'Gasto sem nota', descricao: 'Aluguel, contas da casa, doações…', icone: <PencilIcon /> },
  { href: '/nova-entrada', titulo: 'Entrada', descricao: 'Salário, freela, reembolso…', icone: <EntradaIcon /> },
  { href: '/nova-transferencia', titulo: 'Transferência entre contas', descricao: 'Ex.: da conta salário para a corrente', icone: <TransferirIcon /> },
];

/** Fecha com Esc ou clique fora de `ref` enquanto `aberto`. */
function useFecharFora(aberto: boolean, fechar: () => void, ref: React.RefObject<HTMLElement | null>) {
  useEffect(() => {
    if (!aberto) return;
    const fora = (e: MouseEvent) => ref.current && !ref.current.contains(e.target as Node) && fechar();
    const esc = (e: KeyboardEvent) => e.key === 'Escape' && fechar();
    document.addEventListener('mousedown', fora);
    document.addEventListener('keydown', esc);
    return () => {
      document.removeEventListener('mousedown', fora);
      document.removeEventListener('keydown', esc);
    };
  }, [aberto, fechar, ref]);
}

function ListaOpcoes({ aoEscolher }: { aoEscolher: () => void }) {
  return (
    <ul className="py-1">
      {OPCOES_REGISTRAR.map((o) => (
        <li key={o.href}>
          <Link role="menuitem" href={o.href} onClick={aoEscolher} className="flex items-center gap-3 min-h-14 px-4 py-2 hover:bg-fundo">
            <span className="w-9 h-9 shrink-0 rounded-lg bg-acao-suave text-acao flex items-center justify-center">{o.icone}</span>
            <span className="min-w-0">
              <span className="block text-[15px] font-medium text-texto">{o.titulo}</span>
              <span className="block text-[13px] text-texto-3">{o.descricao}</span>
            </span>
          </Link>
        </li>
      ))}
    </ul>
  );
}

/** Botão "Registrar" do header (desktop): abre um menu com os tipos de registro. */
export default function MenuRegistrar() {
  const [aberto, setAberto] = useState(false);
  const ref = useRef<HTMLDivElement>(null);
  useFecharFora(aberto, () => setAberto(false), ref);

  return (
    <div ref={ref} className="relative">
      <button type="button" onClick={() => setAberto(!aberto)} aria-haspopup="menu" aria-expanded={aberto} className={classeBotao('primario')}>
        <PlusIcon /> Registrar
      </button>
      {aberto && (
        <div role="menu" aria-label="Registrar" className="absolute right-0 top-12 z-40 w-80 rounded-lg border border-linha bg-superficie shadow-sm">
          <ListaOpcoes aoEscolher={() => setAberto(false)} />
        </div>
      )}
    </div>
  );
}

/** "+" da barra inferior (celular): abre as mesmas opções numa folha que sobe da parte de baixo. */
export function BotaoRegistrarCelular() {
  const [aberto, setAberto] = useState(false);
  const ref = useRef<HTMLDivElement>(null);
  useFecharFora(aberto, () => setAberto(false), ref);

  return (
    <>
      <button
        type="button"
        onClick={() => setAberto(true)}
        aria-haspopup="menu"
        aria-expanded={aberto}
        className="flex flex-col items-center justify-center gap-0.5 text-acao"
      >
        <span className="w-11 h-9 rounded-lg bg-acao text-white flex items-center justify-center"><PlusIcon /></span>
        <span className="text-[11px] font-semibold">Registrar</span>
      </button>
      {aberto && (
        <div className="fixed inset-0 z-50 flex items-end bg-black/40">
          <div
            ref={ref}
            role="menu"
            aria-label="Registrar"
            className="w-full rounded-t-xl bg-superficie shadow-sm"
            style={{ paddingBottom: 'env(safe-area-inset-bottom)' }}
          >
            <div className="flex items-center justify-between px-4 pt-4 pb-1">
              <p className="text-[17px] font-semibold">Registrar</p>
              <button
                type="button"
                onClick={() => setAberto(false)}
                aria-label="Fechar"
                className="w-10 h-10 -mr-2 flex items-center justify-center rounded-lg text-texto-3 hover:bg-black/5"
              >
                <CloseIcon />
              </button>
            </div>
            <ListaOpcoes aoEscolher={() => setAberto(false)} />
          </div>
        </div>
      )}
    </>
  );
}
