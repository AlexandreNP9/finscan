import 'server-only';
import { enviarEmail } from './email';
import { urlPublica } from './auth';
import { ROTULO_PERMISSAO, type Permissao } from './permissoes';
import type { ResultadoPedido } from './db/grupos';

// E-mail ao(à) dono(a) quando um membro pede uma permissão (#134). Opcional como o resto do e-mail:
// sem SMTP o texto vai para o log do servidor; o pedido em si sempre fica visível em /grupos.

const escapar = (texto: string) =>
  texto.replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]!);

/**
 * Prepara o aviso de um pedido novo. Lê o endereço público já (dentro do request) e devolve a
 * função de envio, para a rota rodar com `after()` sem atrasar a resposta. null = nada a enviar.
 */
export async function prepararAvisoDePedido(pedido: ResultadoPedido, permissao: Permissao): Promise<(() => Promise<void>) | null> {
  if (!pedido.novo || !pedido.dono) return null;
  const dono = pedido.dono;
  const base = await urlPublica().catch((erro: unknown) => erro as Error);

  return async () => {
    try {
      if (base instanceof Error) throw base;
      const link = `${base}/grupos`;
      const quem = pedido.nomeMembro || 'Um membro';
      const oque = ROTULO_PERMISSAO[permissao].toLowerCase();
      await enviarEmail({
        para: dono.email,
        assunto: `FinScan: ${quem} pediu permissão no grupo "${pedido.nomeGrupo}"`,
        texto:
          `Olá, ${dono.nome}.\n\n${quem} pediu permissão para ${oque} no grupo "${pedido.nomeGrupo}", do qual você é dono(a).\n\n` +
          `Para conceder ou recusar, abra: ${link}\n`,
        html:
          `<p>Olá, ${escapar(dono.nome)}.</p>` +
          `<p><strong>${escapar(quem)}</strong> pediu permissão para <strong>${escapar(oque)}</strong> no grupo ` +
          `"${escapar(pedido.nomeGrupo)}", do qual você é dono(a).</p>` +
          `<p><a href="${escapar(link)}">Conceder ou recusar em Grupos</a></p>`,
      });
    } catch (erro) {
      console.error('Não foi possível avisar o(a) dono(a) do grupo sobre o pedido de permissão:', erro);
    }
  };
}
