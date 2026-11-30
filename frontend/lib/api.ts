import { NextResponse } from 'next/server';
import { ErroSemPermissao, ErroValidacao } from './db/formato';
import { ErroMuitasTentativas, ErroNaoAutenticado, exigirUsuario } from './auth';

/**
 * Não autenticado → 401; sem permissão → 403 (com `permissao` quando dá para pedi-la); validação → 400 (com a mensagem); muitas tentativas →
 * 429 (com Retry-After); qualquer outro → 500 genérico.
 */
export function respostaDeErro(error: unknown, mensagemPadrao: string) {
  if (error instanceof ErroNaoAutenticado) {
    return NextResponse.json({ sucesso: false, erro: error.message }, { status: 401 });
  }
  if (error instanceof ErroSemPermissao) {
    // Com `permissao`, o cliente mostra "Pedir permissão" junto da mensagem.
    return NextResponse.json({ sucesso: false, erro: error.message, ...(error.permissao && { permissao: error.permissao }) }, { status: 403 });
  }
  if (error instanceof ErroMuitasTentativas) {
    return NextResponse.json(
      { sucesso: false, erro: error.message },
      { status: 429, headers: { 'Retry-After': String(error.segundos) } },
    );
  }
  if (error instanceof ErroValidacao) {
    return NextResponse.json({ sucesso: false, erro: error.message }, { status: 400 });
  }
  console.error(mensagemPadrao, error);
  return NextResponse.json({ sucesso: false, erro: mensagemPadrao }, { status: 500 });
}

/**
 * Para handlers que não passam por `respostaDeErro`: devolve a resposta 401 se não houver
 * usuário logado, ou null para seguir.
 */
export async function bloquearSemLogin(): Promise<NextResponse | null> {
  try {
    await exigirUsuario();
    return null;
  } catch (error) {
    return respostaDeErro(error, 'Erro ao verificar sessão');
  }
}
