import { NextResponse } from 'next/server';
import { encerrarOutrasSessoes } from '../../../../lib/auth';
import { respostaDeErro } from '../../../../lib/api';

/** Encerra as sessões da conta em outros navegadores/aparelhos (a atual continua). */
export async function POST() {
  try {
    return NextResponse.json({ sucesso: true, encerradas: await encerrarOutrasSessoes() });
  } catch (error) {
    return respostaDeErro(error, 'Erro ao encerrar as outras sessões');
  }
}
