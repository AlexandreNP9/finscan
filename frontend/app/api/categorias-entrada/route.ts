import { NextResponse, connection } from 'next/server';
import { categoriasEntrada as tabelaCategoriasEntrada } from '../../../lib/db/schema';
import { listarNomes, substituirLista } from '../../../lib/db/repositorio';
import { respostaDeErro } from '../../../lib/api';
import { exigirEscopo } from '../../../lib/auth';

// Categorias das entradas (salário, reembolso…), separadas das de gasto (/api/categorias).

export async function GET() {
  // Evita que o GET seja pré-renderizado no build (cacheComponents) e tente acessar o banco.
  await connection();
  try {
    const { escopo } = await exigirEscopo();
    const categoriasEntrada = await listarNomes(tabelaCategoriasEntrada, escopo);
    return NextResponse.json({ sucesso: true, categoriasEntrada });
  } catch (error) {
    return respostaDeErro(error, 'Erro ao ler categorias de entrada');
  }
}

export async function POST(request: Request) {
  try {
    const { escopo } = await exigirEscopo();
    const { categoriasEntrada } = await request.json();
    await substituirLista(tabelaCategoriasEntrada, categoriasEntrada, escopo);
    return NextResponse.json({ sucesso: true });
  } catch (error) {
    return respostaDeErro(error, 'Erro ao salvar categorias de entrada');
  }
}
