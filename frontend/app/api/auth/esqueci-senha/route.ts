import { NextResponse, after } from 'next/server';
import { solicitarRedefinicao } from '../../../../lib/auth';
import { respostaDeErro } from '../../../../lib/api';

// Responde igual exista a conta ou não (não revela quais e-mails estão cadastrados). A busca da
// conta e o envio do e-mail rodam depois da resposta, para o tempo também não revelar.
export async function POST(request: Request) {
  try {
    const { email } = await request.json();
    after(await solicitarRedefinicao(email));
    return NextResponse.json({ sucesso: true });
  } catch (error) {
    return respostaDeErro(error, 'Erro ao pedir a redefinição de senha');
  }
}
