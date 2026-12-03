import { NextResponse } from 'next/server';
import { categoriasEntrada } from '../../../../lib/db/schema';
import { criarNaLista } from '../../../../lib/db/repositorio';
import { respostaDeErro } from '../../../../lib/api';
import { exigirEscopo } from '../../../../lib/auth';

/**
 * Cria uma categoria de entrada sem sair do registro ("+ Nova categoria de entrada…", #139), antes
 * de "Outros". `{ nome }` → `{ nome, criado }`: se já existe (ignorando acentos/maiúsculas),
 * devolve a existente. Entradas não têm itens, então não há sugestão de itens para mover.
 */
export async function POST(request: Request) {
  try {
    const { escopo } = await exigirEscopo();
    const { nome } = await request.json();
    const resultado = await criarNaLista(categoriasEntrada, nome, escopo);
    return NextResponse.json({ sucesso: true, ...resultado });
  } catch (error) {
    return respostaDeErro(error, 'Erro ao criar a categoria de entrada');
  }
}
