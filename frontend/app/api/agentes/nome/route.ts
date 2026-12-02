import { NextResponse } from 'next/server';
import { renomearAgente } from '../../../../lib/db/repositorio';
import { respostaDeErro } from '../../../../lib/api';
import { exigirEscopo } from '../../../../lib/auth';

/** Renomeia uma conta sem perder transações nem saldo: `{ nomeAtual, nomeNovo }` → `{ nome }` gravado. */
export async function PUT(request: Request) {
  try {
    const { escopo } = await exigirEscopo();
    const { nomeAtual, nomeNovo } = await request.json();
    const nome = await renomearAgente(escopo, nomeAtual, nomeNovo);
    return NextResponse.json({ sucesso: true, nome });
  } catch (error) {
    return respostaDeErro(error, 'Erro ao renomear a conta');
  }
}
