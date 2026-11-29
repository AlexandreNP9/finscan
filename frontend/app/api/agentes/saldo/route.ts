import { NextResponse } from 'next/server';
import { definirSaldoInicial } from '../../../../lib/db/repositorio';
import { respostaDeErro } from '../../../../lib/api';
import { exigirEscopo } from '../../../../lib/auth';

/** Ajusta o saldo de uma conta: `{ nome, saldo: "1234,50", data: "AAAA-MM-DD" }` (saldo ao fim desse dia). */
export async function PUT(request: Request) {
  try {
    const { escopo } = await exigirEscopo();
    const { nome, saldo, data } = await request.json();
    await definirSaldoInicial(escopo, nome, saldo, data);
    return NextResponse.json({ sucesso: true });
  } catch (error) {
    return respostaDeErro(error, 'Erro ao ajustar o saldo');
  }
}
