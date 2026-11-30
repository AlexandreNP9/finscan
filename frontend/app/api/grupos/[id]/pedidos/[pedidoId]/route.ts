import { NextResponse } from 'next/server';
import { responderPedido } from '../../../../../../lib/db/grupos';
import { respostaDeErro } from '../../../../../../lib/api';
import { exigirUsuario } from '../../../../../../lib/auth';

/** O(a) dono(a) responde a um pedido pendente: `{ acao: 'conceder' | 'recusar' }`. */
export async function POST(request: Request, ctx: RouteContext<'/api/grupos/[id]/pedidos/[pedidoId]'>) {
  try {
    const usuario = await exigirUsuario();
    const { id, pedidoId } = await ctx.params;
    const { acao } = await request.json();
    if (!(await responderPedido(usuario.id, Number(id), Number(pedidoId), acao))) {
      return NextResponse.json({ sucesso: false, erro: 'Pedido não encontrado (talvez já tenha sido respondido).' }, { status: 404 });
    }
    return NextResponse.json({ sucesso: true });
  } catch (error) {
    return respostaDeErro(error, 'Erro ao responder o pedido');
  }
}
