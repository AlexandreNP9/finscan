import { NextResponse } from 'next/server';
import { agentes } from '../../../../lib/db/schema';
import { criarNaLista } from '../../../../lib/db/repositorio';
import { respostaDeErro } from '../../../../lib/api';
import { exigirEscopo } from '../../../../lib/auth';

/**
 * Cria uma conta sem sair do registro ("+ Nova conta…", #137), no fim da lista. `{ nome }` →
 * `{ nome, criado }`: se já existe uma igual (ignorando acentos/maiúsculas), devolve a existente.
 */
export async function POST(request: Request) {
  try {
    const { escopo } = await exigirEscopo();
    const { nome } = await request.json();
    const resultado = await criarNaLista(agentes, nome, escopo);
    return NextResponse.json({ sucesso: true, ...resultado });
  } catch (error) {
    return respostaDeErro(error, 'Erro ao criar a conta');
  }
}
