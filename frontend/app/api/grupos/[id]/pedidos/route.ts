import { NextResponse, after, connection } from 'next/server';
import { listarPedidosPendentes, pedirPermissao } from '../../../../../lib/db/grupos';
import { respostaDeErro } from '../../../../../lib/api';
import { exigirUsuario } from '../../../../../lib/auth';
import { prepararAvisoDePedido } from '../../../../../lib/avisos-grupo';
import { ehPermissao } from '../../../../../lib/permissoes';

type Ctx = RouteContext<'/api/grupos/[id]/pedidos'>;

const naoEncontrado = () => NextResponse.json({ sucesso: false, erro: 'Grupo não encontrado' }, { status: 404 });

/** Pedidos de permissão pendentes do grupo (só o(a) dono(a)). */
export async function GET(_request: Request, ctx: Ctx) {
  await connection();
  try {
    const usuario = await exigirUsuario();
    const pedidos = await listarPedidosPendentes(usuario.id, Number((await ctx.params).id));
    if (!pedidos) return naoEncontrado();
    return NextResponse.json({ sucesso: true, pedidos });
  } catch (error) {
    return respostaDeErro(error, 'Erro ao ler pedidos de permissão');
  }
}

/**
 * Um membro pede ao(à) dono(a) uma permissão: `{ permissao }`. Idempotente (um pendente por
 * permissão); só um pedido novo gera e-mail ao(à) dono(a).
 */
export async function POST(request: Request, ctx: Ctx) {
  try {
    const usuario = await exigirUsuario();
    const { permissao } = await request.json();
    const pedido = await pedirPermissao(usuario.id, Number((await ctx.params).id), permissao);
    if (!pedido) return naoEncontrado();
    const aviso = ehPermissao(permissao) ? await prepararAvisoDePedido(pedido, permissao) : null;
    if (aviso) after(aviso);
    return NextResponse.json({ sucesso: true, criadoEm: pedido.criadoEm, novo: pedido.novo });
  } catch (error) {
    return respostaDeErro(error, 'Erro ao pedir permissão');
  }
}
