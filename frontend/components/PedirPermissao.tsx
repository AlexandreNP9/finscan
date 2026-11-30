"use client";

import { useState } from 'react';
import { buscarApi, permissaoDaMensagem } from '../lib/cliente';
import { useContexto } from '../lib/contexto-cliente';
import type { Permissao } from '../lib/permissoes';

// Pedidos feitos nesta página (o contexto é carregado uma vez por página, então guarda aqui o que
// foi enviado depois, para todas as mensagens iguais mostrarem "Pedido enviado").
const enviadosNestaPagina = new Map<Permissao, string>();

/** Data local (dd/mm/aaaa) de um instante ISO. */
const data = (iso: string) => new Date(iso).toLocaleDateString('pt-BR');

/**
 * Botão "Pedir permissão" para a permissão que faltou (#134). Só aparece para membro ativo de um
 * grupo ativo que não seja o(a) dono(a); se já há pedido pendente, mostra quando foi enviado.
 */
export default function PedirPermissao({ permissao, className = '' }: { permissao: Permissao; className?: string }) {
  const dados = useContexto();
  const [enviadoEm, setEnviadoEm] = useState<string | null>(null);
  const [enviando, setEnviando] = useState(false);
  const [erro, setErro] = useState('');

  const c = dados?.contexto;
  if (!c || c.tipo !== 'grupo' || c.somenteLeitura || c.souHost) return null;

  const jaEnviado = enviadoEm ?? enviadosNestaPagina.get(permissao) ?? dados.meusPedidos.find((p) => p.permissao === permissao)?.criadoEm;

  const pedir = async () => {
    setEnviando(true);
    setErro('');
    try {
      const res = await buscarApi(`/api/grupos/${c.grupoId}/pedidos`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ permissao }),
      });
      const d = await res.json().catch(() => null);
      if (res.ok && d?.sucesso) {
        enviadosNestaPagina.set(permissao, d.criadoEm);
        setEnviadoEm(d.criadoEm);
      } else {
        setErro(d?.erro || 'Não foi possível enviar o pedido.');
      }
    } catch {
      setErro('Erro de conexão.');
    }
    setEnviando(false);
  };

  const dono = c.nomeDono || 'o(a) dono(a) do grupo';

  return (
    <div className={`mt-2 flex flex-wrap items-center gap-x-3 gap-y-1 ${className}`}>
      {jaEnviado ? (
        <span role="status" className="text-[13px] text-texto-2">
          ✓ Pedido enviado em {data(jaEnviado)}. {dono} vê o pedido em Grupos.
        </span>
      ) : (
        <button
          type="button"
          onClick={pedir}
          disabled={enviando}
          className="min-h-9 rounded-lg border border-current/30 bg-superficie px-3 text-[14px] font-semibold text-texto hover:bg-fundo disabled:opacity-50"
        >
          {enviando ? 'Enviando…' : 'Pedir permissão'}
        </button>
      )}
      {erro && <span role="alert" className="text-[13px]">{erro}</span>}
    </div>
  );
}

/** Para erros mostrados fora de `<Aviso>`: oferece o pedido se a mensagem for um 403 de permissão. */
export function PedirSeFaltouPermissao({ mensagem, className }: { mensagem: string | null | undefined; className?: string }) {
  const permissao = mensagem ? permissaoDaMensagem(mensagem) : undefined;
  return permissao ? <PedirPermissao permissao={permissao} className={className} /> : null;
}
