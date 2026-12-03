import { NextResponse } from 'next/server';
import { categorias } from '../../../../lib/db/schema';
import { criarNaLista, lerObjetivo, listarItensCategorizados, type Escopo } from '../../../../lib/db/repositorio';
import { ErroValidacao } from '../../../../lib/db/formato';
import { respostaDeErro } from '../../../../lib/api';
import { exigirEscopo } from '../../../../lib/auth';
import { gerarJson, modeloGemini, trechoObjetivo } from '../../../../lib/ia';
import type { CandidatoRemapeamento } from '../../../../types';

// Quantos itens já categorizados (os mais recentes) a IA avalia para mover à categoria nova.
const LIMITE_ITENS = 300;

/**
 * Cria uma categoria (antes de "Outros"; se já existir, ignorando acentos/maiúsculas, devolve a
 * existente em `nome`) e pergunta à IA quais itens já categorizados se encaixam melhor nela. Nada
 * é movido aqui: o usuário revisa os candidatos e confirma em /api/categorias/mover. Se a IA
 * falhar, a categoria continua criada. Com `sugerir: false` (registro de gasto), pula a IA.
 */
export async function POST(request: Request) {
  let escopo: Escopo;
  let nome: string;
  let sugerir: boolean;
  try {
    ({ escopo } = await exigirEscopo());
    const corpo = await request.json();
    if (typeof corpo.nome !== 'string' || !corpo.nome.trim()) throw new ErroValidacao('Informe o nome da categoria.');
    sugerir = corpo.sugerir !== false;
    let criado: boolean;
    ({ nome, criado } = await criarNaLista(categorias, corpo.nome, escopo));
    // Categoria que já existia não é "nova": nada a sugerir.
    sugerir &&= criado;
  } catch (error) {
    return respostaDeErro(error, 'Erro ao criar categoria');
  }

  const modelo = modeloGemini();
  if (!modelo || !sugerir) return NextResponse.json({ sucesso: true, nome, candidatos: [] });

  try {
    const [itens, objetivo] = await Promise.all([
      listarItensCategorizados(escopo, nome, LIMITE_ITENS),
      lerObjetivo(escopo),
    ]);
    if (itens.length === 0) return NextResponse.json({ sucesso: true, nome, candidatos: [] });

    const prompt = `
      Você é um assistente financeiro que organiza itens de compras em categorias.
      ${trechoObjetivo(objetivo)}

      O usuário acabou de criar a categoria "${nome}". Abaixo estão itens que ele já categorizou
      (id, descrição e categoria atual). Indique os itens que se encaixam CLARAMENTE melhor em "${nome}"
      do que na categoria atual. Na dúvida, deixe o item onde está.

      Itens:
      ${JSON.stringify(itens)}

      Devolva APENAS um JSON neste formato: { "ids": [123, 456] }
    `;

    const resposta = (await gerarJson(modelo, prompt)) as { ids?: unknown };
    const ids = new Set(Array.isArray(resposta?.ids) ? resposta.ids.map(Number) : []);
    const candidatos: CandidatoRemapeamento[] = itens.filter((i) => ids.has(i.id));
    return NextResponse.json({ sucesso: true, nome, candidatos });
  } catch (error) {
    console.error('Erro na IA ao sugerir remapeamento:', error);
    return NextResponse.json({ sucesso: true, nome, candidatos: [], aviso: 'Categoria criada, mas a IA não conseguiu analisar os itens antigos.' });
  }
}
