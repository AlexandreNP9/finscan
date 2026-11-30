import type { ReactNode } from 'react';
import { permissaoDaMensagem } from '../lib/cliente';
import type { Permissao } from '../lib/permissoes';
import PedirPermissao from './PedirPermissao';

type Tipo = 'erro' | 'sucesso' | 'alerta' | 'info';

const ESTILOS: Record<Tipo, string> = {
  erro: 'bg-erro-suave text-erro',
  sucesso: 'bg-sucesso-suave text-sucesso',
  alerta: 'bg-alerta-suave text-alerta',
  info: 'bg-acao-suave text-texto-2',
};

type Props = {
  tipo: Tipo;
  children: ReactNode;
  className?: string;
  /**
   * Permissão de grupo que faltou: mostra "Pedir permissão" abaixo do texto. Num erro cujo texto é
   * uma mensagem 403 recebida por `buscarApi`, é detectada sozinha (#134).
   */
  permissao?: Permissao;
};

/** Mensagem inline (substitui os `alert()` nativos). Erros e alertas são anunciados a leitores de tela. */
export default function Aviso({ tipo, children, className = '', permissao }: Props) {
  const papel = tipo === 'erro' || tipo === 'alerta' ? 'alert' : 'status';
  const pedir = permissao ?? (tipo === 'erro' && typeof children === 'string' ? permissaoDaMensagem(children) : undefined);
  return (
    <div role={papel} className={`rounded-lg px-3 py-2.5 text-[14px] leading-snug ${ESTILOS[tipo]} ${className}`}>
      {children}
      {pedir && <PedirPermissao permissao={pedir} />}
    </div>
  );
}
