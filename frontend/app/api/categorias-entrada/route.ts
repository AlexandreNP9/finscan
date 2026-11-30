import { NextResponse, connection } from 'next/server';
import { categoriasEntrada as tabelaCategoriasEntrada } from '../../../lib/db/schema';
import { listarNomes, substituirLista } from '../../../lib/db/repositorio';
import { respostaDeErro } from '../../../lib/api';
import { exigirEscopo } from '../../../lib/auth';
import { ordenarCategorias } from '../../../lib/categorias';

// Categorias das entradas (salário, reembolso…), separadas das de gasto (/api/categorias).

export async function GET() {
  // Evita que o GET seja pré-renderizado no build (cacheComponents) e tente acessar o banco.
  await connection();
  try {
    const { escopo } = await exigirEscopo();
    // Ordem alfabética ("Outros" no fim) para facilitar a escolha nos seletores.
    const categoriasEntrada = ordenarCategorias(await listarNomes(tabelaCategoriasEntrada, escopo));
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
