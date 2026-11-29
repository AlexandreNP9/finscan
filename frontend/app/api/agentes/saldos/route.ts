import { NextResponse, connection } from 'next/server';
import { listarSaldos } from '../../../../lib/db/repositorio';
import { respostaDeErro } from '../../../../lib/api';
import { exigirEscopo } from '../../../../lib/auth';

/** Saldo atual de cada conta (fonte pagadora) do escopo. */
export async function GET() {
  // Evita que o GET seja pré-renderizado no build (cacheComponents) e tente acessar o banco.
  await connection();
  try {
    const { escopo } = await exigirEscopo();
    const saldos = await listarSaldos(escopo);
    return NextResponse.json({ sucesso: true, saldos });
  } catch (error) {
    return respostaDeErro(error, 'Erro ao calcular os saldos');
  }
}
