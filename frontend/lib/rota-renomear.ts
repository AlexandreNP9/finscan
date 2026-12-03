import { NextResponse } from 'next/server';
import { renomearNaLista } from './db/repositorio';
import { respostaDeErro } from './api';
import { exigirEscopo } from './auth';
import { agentes, categorias, categoriasEntrada } from './db/schema';

type Tabela = typeof categorias | typeof categoriasEntrada | typeof agentes;

/**
 * Handler do `PUT /api/<lista>/nome` (#140, #148): `{ nomeAtual, nomeNovo }` → `{ nome }` gravado.
 * Renomeia no próprio registro, sem perder o que aponta para ele.
 */
export function rotaRenomear(tabela: Tabela, mensagemErro: string) {
  return async function PUT(request: Request) {
    try {
      const { escopo } = await exigirEscopo();
      const { nomeAtual, nomeNovo } = await request.json();
      const nome = await renomearNaLista(tabela, escopo, nomeAtual, nomeNovo);
      return NextResponse.json({ sucesso: true, nome });
    } catch (error) {
      return respostaDeErro(error, mensagemErro);
    }
  };
}
