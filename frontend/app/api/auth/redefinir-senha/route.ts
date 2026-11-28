import { NextResponse } from 'next/server';
import { redefinirSenha } from '../../../../lib/auth';
import { respostaDeErro } from '../../../../lib/api';

export async function POST(request: Request) {
  try {
    const { token, senha } = await request.json();
    const usuario = await redefinirSenha(token, senha);
    return NextResponse.json({ sucesso: true, usuario });
  } catch (error) {
    return respostaDeErro(error, 'Erro ao redefinir a senha');
  }
}
