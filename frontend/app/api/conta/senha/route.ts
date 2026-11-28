import { NextResponse } from 'next/server';
import { trocarSenha } from '../../../../lib/auth';
import { respostaDeErro } from '../../../../lib/api';

export async function POST(request: Request) {
  try {
    const { senhaAtual, novaSenha } = await request.json();
    await trocarSenha(senhaAtual, novaSenha);
    return NextResponse.json({ sucesso: true });
  } catch (error) {
    return respostaDeErro(error, 'Erro ao trocar a senha');
  }
}
