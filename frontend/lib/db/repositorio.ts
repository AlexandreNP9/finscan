import { alias } from 'drizzle-orm/pg-core';
import { and, asc, count, desc, eq, getTableColumns, gt, inArray, isNull, lt, lte, ne, notInArray, or, sql, type Column } from 'drizzle-orm';
import { db, type Db } from './index';
import { agentes, categorias, categoriasEntrada, grupos, itens, sessoes, tentativasAuth, tokensRedefinicao, transacoes, usuarios } from './schema';
import { brParaNumeric, ErroSemPermissao, ErroValidacao, numericParaBr, validarData, validarHora, validarMes } from './formato';
import type { Privilegios } from './grupos';
import { CATEGORIAS_ENTRADA_PADRAO, CATEGORIAS_PADRAO } from './categorias-padrao';
import { mensagemSemPermissao, PRIVILEGIO_DA_PERMISSAO, type Permissao } from '../permissoes';
import { mesmoNome } from '../categorias';
import { centavosDe, ratearDesconto } from '../desconto';
import type { Item, SaldoConta, Transacao } from '../../types';

/** Conta de destino de uma transferência (segundo join em `agentes`). */
const agentesDestino = alias(agentes, 'agentes_destino');

// Camada de acesso a dados. A API continua expondo o mesmo formato da época dos arquivos JSON
// (valores em string no padrão brasileiro, `categoria: ''` para item pendente, nomes em vez de ids),
// então as páginas não precisam saber que existe um banco relacional por trás.

type Tx = Parameters<Parameters<Db['transaction']>[0]>[0];
type TabelaLista = typeof categorias | typeof categoriasEntrada | typeof agentes;

/**
 * De quem são os dados que uma operação lê ou grava: a conta pessoal de um usuário ou um grupo.
 * Em `pessoal`, `usuarioId` null só ocorre no seed sem e-mail, que trabalha com os dados ainda
 * sem dono. Em `grupo`, `usuarioId` é quem está agindo (vira o autor das transações que registrar),
 * com os privilégios dele no grupo. `somenteLeitura`: ex-membro ou grupo finalizado. `ate`: quem
 * saiu só enxerga as transações registradas até a saída.
 */
export type Escopo =
  | { tipo: 'pessoal'; usuarioId: number | null }
  | {
      tipo: 'grupo';
      usuarioId: number;
      grupoId: number;
      privilegios: Privilegios;
      somenteLeitura: boolean;
      ate: Date | null;
      /** Nome do(a) dono(a) (host) para as mensagens de permissão; '' se a conta foi excluída. */
      nomeDono: string;
    };

export const escopoPessoal = (usuarioId: number | null): Escopo => ({ tipo: 'pessoal', usuarioId });

function doDono(coluna: Column, usuarioId: number | null) {
  return usuarioId === null ? isNull(coluna) : eq(coluna, usuarioId);
}

/**
 * Filtro "pertence a este escopo" para tabelas com `usuario_id` + `grupo_id`. No pessoal, exigir
 * `grupo_id` null é essencial: transações de grupo também guardam o `usuario_id` de quem registrou.
 */
function doEscopo(tabela: { usuarioId: Column; grupoId: Column }, e: Escopo) {
  return e.tipo === 'grupo' ? eq(tabela.grupoId, e.grupoId) : and(doDono(tabela.usuarioId, e.usuarioId), isNull(tabela.grupoId));
}

/** Transações visíveis no escopo (para ex-membro, só as registradas até a saída). */
function transacoesDoEscopo(e: Escopo) {
  const base = doEscopo(transacoes, e);
  return e.tipo === 'grupo' && e.ate ? and(base, lte(transacoes.criadoEm, e.ate)) : base;
}

/**
 * Na conta pessoal tudo é permitido; no grupo, depende do privilégio e de o grupo não estar somente
 * leitura. A falta de privilégio leva a permissão no erro, para o membro poder pedi-la (#134).
 */
function exigirPermissao(e: Escopo, acao: Permissao): void {
  if (e.tipo !== 'grupo') return;
  if (e.somenteLeitura) throw new ErroSemPermissao('Este grupo está disponível só para consulta.');
  if (!e.privilegios[PRIVILEGIO_DA_PERMISSAO[acao]]) throw new ErroSemPermissao(mensagemSemPermissao(acao, e.nomeDono), acao);
}

/** Colunas de dono de uma linha nova de categoria/agente. */
function donoDaLista(e: Escopo) {
  return e.tipo === 'grupo' ? { usuarioId: null, grupoId: e.grupoId } : { usuarioId: e.usuarioId, grupoId: null };
}

// ---------- Categorias / Agentes (listas de nomes, uma por dono) ----------

export async function listarNomes(tabela: TabelaLista, escopo: Escopo): Promise<string[]> {
  const linhas = await db
    .select({ nome: tabela.nome })
    .from(tabela)
    .where(doEscopo(tabela, escopo))
    .orderBy(asc(tabela.ordem), asc(tabela.id));
  return linhas.map((l) => l.nome);
}

/** Substitui a lista inteira do dono (semântica do POST das telas de gerenciamento). */
export async function substituirLista(tabela: TabelaLista, nomes: unknown, escopo: Escopo): Promise<void> {
  if (!Array.isArray(nomes) || nomes.some((n) => typeof n !== 'string')) {
    throw new ErroValidacao('A lista deve ser um array de textos.');
  }
  exigirPermissao(escopo, 'gerenciarListas');
  const limpos = [...new Set((nomes as string[]).map((n) => n.trim()).filter(Boolean))];
  const doDonoDaLista = doEscopo(tabela, escopo);
  const dono = donoDaLista(escopo);

  await db.transaction(async (tx) => {
    if (limpos.length > 0) {
      await tx.delete(tabela).where(and(doDonoDaLista, notInArray(tabela.nome, limpos)));
      await tx
        .insert(tabela)
        .values(limpos.map((nome, ordem) => ({ ...dono, nome, ordem })))
        .onConflictDoUpdate({ target: [tabela.usuarioId, tabela.grupoId, tabela.nome], set: { ordem: sql`excluded.ordem` } });
    } else {
      await tx.delete(tabela).where(doDonoDaLista);
    }
  });
}

/** Acrescenta nomes ao fim da lista do dono, ignorando os que já existem (usado pelo seed). */
export async function acrescentarNomes(tabela: TabelaLista, nomes: string[], escopo: Escopo): Promise<void> {
  if (nomes.length === 0) return;
  exigirPermissao(escopo, 'gerenciarListas');
  const [{ maior }] = await db
    .select({ maior: sql<number>`coalesce(max(${tabela.ordem}), -1)::int` })
    .from(tabela)
    .where(doEscopo(tabela, escopo));
  await db
    .insert(tabela)
    .values(nomes.map((nome, i) => ({ ...donoDaLista(escopo), nome, ordem: maior + 1 + i })))
    .onConflictDoNothing({ target: [tabela.usuarioId, tabela.grupoId, tabela.nome] });
}

/**
 * Cria um nome na lista sem sair do formulário ("+ Nova conta…", "+ Nova categoria…"; #137, #139).
 * Se já houver um igual ignorando acentos/maiúsculas, nada é criado e volta o nome existente.
 * Categorias entram antes de "Outros" (como as padrão acrescentadas depois); contas, no fim.
 */
export async function criarNaLista(tabela: TabelaLista, nome: unknown, escopo: Escopo): Promise<{ nome: string; criado: boolean }> {
  exigirPermissao(escopo, 'gerenciarListas');
  const limpo = texto(nome);
  if (!limpo) throw new ErroValidacao('Informe o nome.');
  if (limpo.length > 100) throw new ErroValidacao('O nome pode ter no máximo 100 caracteres.');

  return db.transaction(async (tx) => {
    const atuais = await tx
      .select({ id: tabela.id, nome: tabela.nome, ordem: tabela.ordem })
      .from(tabela)
      .where(doEscopo(tabela, escopo))
      .orderBy(asc(tabela.ordem), asc(tabela.id));
    const existente = atuais.find((l) => mesmoNome(l.nome, limpo));
    if (existente) return { nome: existente.nome, criado: false };

    const outros = tabela === agentes ? undefined : atuais.find((l) => mesmoNome(l.nome, 'Outros'));
    let ordem = atuais.reduce((maior, l) => Math.max(maior, l.ordem), -1) + 1;
    if (outros) {
      // Abre espaço: "Outros" e o que vier depois dele descem uma posição.
      ordem = outros.ordem;
      await tx
        .update(tabela)
        .set({ ordem: sql`${tabela.ordem} + 1` })
        .where(and(doEscopo(tabela, escopo), sql`${tabela.ordem} >= ${ordem}`));
    }
    const inseridos = await tx
      .insert(tabela)
      .values({ ...donoDaLista(escopo), nome: limpo, ordem })
      .onConflictDoNothing({ target: [tabela.usuarioId, tabela.grupoId, tabela.nome] })
      .returning({ id: tabela.id });
    // Outra aba criou o mesmo nome entre a leitura e o insert.
    return { nome: limpo, criado: inseridos.length > 0 };
  });
}

// ---------- Objetivo (do usuário ou do grupo) e remapeamento de categorias ----------

const TAMANHO_MAX_OBJETIVO = 300;

export async function lerObjetivo(escopo: Escopo): Promise<string> {
  const [linha] =
    escopo.tipo === 'grupo'
      ? await db.select({ objetivo: grupos.objetivo }).from(grupos).where(eq(grupos.id, escopo.grupoId))
      : escopo.usuarioId === null
        ? []
        : await db.select({ objetivo: usuarios.objetivo }).from(usuarios).where(eq(usuarios.id, escopo.usuarioId));
  return linha?.objetivo ?? '';
}

export async function gravarObjetivo(escopo: Escopo, objetivo: unknown): Promise<string> {
  exigirPermissao(escopo, 'gerenciarListas');
  if (typeof objetivo !== 'string') throw new ErroValidacao('O objetivo deve ser um texto.');
  const limpo = objetivo.trim();
  if (limpo.length > TAMANHO_MAX_OBJETIVO) {
    throw new ErroValidacao(`O objetivo pode ter no máximo ${TAMANHO_MAX_OBJETIVO} caracteres.`);
  }
  if (escopo.tipo === 'grupo') {
    await db.update(grupos).set({ objetivo: limpo }).where(eq(grupos.id, escopo.grupoId));
  } else if (escopo.usuarioId !== null) {
    await db.update(usuarios).set({ objetivo: limpo }).where(eq(usuarios.id, escopo.usuarioId));
  }
  return limpo;
}

export type ItemCategorizado = { id: number; descricao: string; categoria: string };

/**
 * Itens já categorizados do escopo (os mais recentes primeiro), exceto os da categoria
 * informada: candidatos a serem movidos para ela.
 */
export async function listarItensCategorizados(escopo: Escopo, excetoCategoria: string, limite: number): Promise<ItemCategorizado[]> {
  return db
    .select({ id: itens.id, descricao: itens.descricao, categoria: categorias.nome })
    .from(itens)
    .innerJoin(transacoes, eq(itens.transacaoId, transacoes.id))
    .innerJoin(categorias, eq(itens.categoriaId, categorias.id))
    .where(and(transacoesDoEscopo(escopo), sql`${categorias.nome} <> ${excetoCategoria}`))
    .orderBy(desc(transacoes.dataEmissao), desc(itens.id))
    .limit(limite);
}

/** Move itens do escopo para uma categoria dele. Ids de fora do escopo são ignorados. */
export async function moverItensParaCategoria(escopo: Escopo, idsItens: unknown, nomeCategoria: unknown): Promise<number> {
  exigirPermissao(escopo, 'editarTodas');
  if (!Array.isArray(idsItens) || idsItens.some((id) => !Number.isInteger(id))) {
    throw new ErroValidacao('"itens" deve ser uma lista de ids.');
  }
  const nome = texto(nomeCategoria);
  const [categoria] = await db
    .select({ id: categorias.id })
    .from(categorias)
    .where(and(doEscopo(categorias, escopo), eq(categorias.nome, nome)));
  if (!categoria) throw new ErroValidacao(`Categoria "${nome}" não está cadastrada.`);
  if (idsItens.length === 0) return 0;

  const movidos = await db
    .update(itens)
    .set({ categoriaId: categoria.id })
    .where(
      and(
        inArray(itens.id, idsItens as number[]),
        inArray(itens.transacaoId, db.select({ id: transacoes.id }).from(transacoes).where(transacoesDoEscopo(escopo))),
      ),
    )
    .returning({ id: itens.id });
  return movidos.length;
}

// ---------- Transações ----------

/** Transações do escopo (as mais recentes primeiro). */
export async function listarTransacoes(escopo: Escopo): Promise<Transacao[]> {
  const cabecalhos = await db
    .select({
      ...getTableColumns(transacoes),
      agente: agentes.nome,
      agenteDestino: agentesDestino.nome,
      usuario: usuarios.nome,
      categoriaEntrada: categoriasEntrada.nome,
    })
    .from(transacoes)
    .leftJoin(agentes, eq(transacoes.agenteId, agentes.id))
    .leftJoin(agentesDestino, eq(transacoes.agenteDestinoId, agentesDestino.id))
    .leftJoin(categoriasEntrada, eq(transacoes.categoriaEntradaId, categoriasEntrada.id))
    .leftJoin(usuarios, eq(transacoes.usuarioId, usuarios.id))
    .where(transacoesDoEscopo(escopo))
    .orderBy(desc(transacoes.id));

  const linhasItens = await db
    .select({ ...getTableColumns(itens), categoria: categorias.nome })
    .from(itens)
    .innerJoin(transacoes, eq(itens.transacaoId, transacoes.id))
    .leftJoin(categorias, eq(itens.categoriaId, categorias.id))
    .where(transacoesDoEscopo(escopo))
    .orderBy(asc(itens.transacaoId), asc(itens.ordem), asc(itens.id));

  const itensPorTransacao = new Map<number, Item[]>();
  for (const i of linhasItens) {
    const lista = itensPorTransacao.get(i.transacaoId) ?? [];
    lista.push({
      id: i.id,
      codigo: i.codigo ?? '',
      descricao: i.descricao,
      qtd: numericParaBr(i.qtd, 0),
      un: i.un,
      vlUnit: numericParaBr(i.vlUnit, 2),
      vlTotal: numericParaBr(i.vlTotal, 2),
      desconto: numericParaBr(i.desconto, 2),
      categoria: i.categoria ?? '',
      acrescimo: i.acrescimo,
    });
    itensPorTransacao.set(i.transacaoId, lista);
  }

  return cabecalhos.map((t) => ({
    id: t.id,
    tipo: t.tipo,
    categoriaEntrada: t.categoriaEntrada ?? '',
    chaveAcesso: t.chaveAcesso ?? '',
    valorTotal: numericParaBr(t.valorTotal, 2),
    desconto: numericParaBr(t.desconto, 2),
    estabelecimento: t.estabelecimento,
    dataEmissao: t.dataEmissao ?? '',
    horaEmissao: t.horaEmissao ? t.horaEmissao.slice(0, 5) : '',
    mesReferencia: t.mesReferencia ?? '',
    agenteOrigem: t.agente ?? '',
    agenteDestino: t.agenteDestino ?? '',
    usuario: t.usuario ?? '',
    items: itensPorTransacao.get(t.id) ?? [],
  }));
}

/**
 * Insere uma transação vinda da UI no escopo; o autor é `escopo.usuarioId` (null só no seed sem
 * usuário). Ids de itens enviados pelo cliente são ignorados. `tipo: 'entrada'` registra dinheiro
 * recebido (sem itens); sem `tipo`, é uma saída, como antes.
 */
export async function criarTransacao(payload: unknown, escopo: Escopo): Promise<number> {
  exigirPermissao(escopo, 'registrar');
  const p = exigirObjeto(payload, 'transação');
  const tipo = lerTipo(p.tipo);
  const itensEntrada = exigirItens(p.items);
  validarTipo(tipo, p, itensEntrada);

  return db.transaction(async (tx) => {
    const cabecalho = await lerCabecalho(tx, p, escopo, tipo);
    const grupoId = escopo.tipo === 'grupo' ? escopo.grupoId : null;
    const [{ id }] = await tx
      .insert(transacoes)
      .values({ ...cabecalho, tipo, usuarioId: escopo.usuarioId, grupoId })
      .returning({ id: transacoes.id });
    const categoriaIds = await resolverCategorias(tx, itensEntrada, escopo);
    if (itensEntrada.length > 0) {
      const linhas = itensEntrada.map((i, ordem) => lerItem(i, ordem, id, categoriaIds));
      // Cliente que só mandou o desconto da nota (sem o de cada item): rateia aqui, fora do acréscimo.
      const descontoNota = centavosDe(numericParaBr(cabecalho.desconto, 2));
      if (descontoNota > 0 && !itensEntrada.some((i) => 'desconto' in i)) {
        const partes = ratearDesconto(linhas.map((l) => (l.acrescimo ? 0 : centavosDe(numericParaBr(l.vlTotal, 2)))), descontoNota);
        linhas.forEach((l, k) => { l.desconto = centavosParaNumeric(partes[k]); });
      }
      await tx.insert(itens).values(linhas.map((l) => ({ ...l, desconto: l.desconto ?? '0', acrescimo: l.acrescimo ?? false })));
      await recalcularDesconto(tx, id);
    }
    return id;
  });
}

/**
 * Substitui cabeçalho e itens de uma transação existente. Itens cujo `id` já pertence à transação
 * são atualizados, os demais são inseridos e os que sumiram do payload são removidos. O tipo
 * (saída/entrada) é o gravado; o do payload é ignorado.
 * Retorna false se a transação não existir ou não pertencer ao escopo.
 */
export async function atualizarTransacao(payload: unknown, escopo: Escopo): Promise<boolean> {
  const p = exigirObjeto(payload, 'transação');
  if (typeof p.id !== 'number') throw new ErroValidacao('Transação sem id.');
  const transacaoId = p.id;
  const itensEntrada = exigirItens(p.items);

  return db.transaction(async (tx) => {
    // Dono primeiro: transação de outro escopo é "não encontrada", sem validar o resto do payload.
    const [existente] = await tx
      .select({ id: transacoes.id, autorId: transacoes.usuarioId, tipo: transacoes.tipo })
      .from(transacoes)
      .where(and(eq(transacoes.id, transacaoId), transacoesDoEscopo(escopo)));
    if (!existente) return false;
    // No grupo, editar a compra de outro membro exige "editar todas"; a própria, só não estar somente leitura.
    if (escopo.tipo === 'grupo' && (escopo.somenteLeitura || existente.autorId !== escopo.usuarioId)) {
      exigirPermissao(escopo, 'editarTodas');
    }
    validarTipo(existente.tipo, p, itensEntrada);

    // Payload sem `mesReferencia`/`categoriaEntrada` (cliente que não conhece o campo) mantém o valor gravado.
    const { mesReferencia, categoriaEntradaId, ...resto } = await lerCabecalho(tx, p, escopo, existente.tipo);
    const cabecalho = {
      ...resto,
      ...('mesReferencia' in p ? { mesReferencia } : {}),
      ...('categoriaEntrada' in p || existente.tipo === 'saida' ? { categoriaEntradaId } : {}),
    };
    await tx.update(transacoes).set(cabecalho).where(eq(transacoes.id, transacaoId));

    const existentes = new Set(
      (await tx.select({ id: itens.id }).from(itens).where(eq(itens.transacaoId, transacaoId))).map((l) => l.id),
    );
    const categoriaIds = await resolverCategorias(tx, itensEntrada, escopo);
    const mantidos = new Set<number>();

    for (const [ordem, entrada] of itensEntrada.entries()) {
      // Item sem `desconto`/`acrescimo` no payload (cliente que não conhece o campo) mantém o gravado.
      const { desconto, acrescimo, ...valores } = lerItem(entrada, ordem, transacaoId, categoriaIds);
      const idEntrada = entrada.id;
      if (typeof idEntrada === 'number' && existentes.has(idEntrada)) {
        const opcionais = { ...(desconto === undefined ? {} : { desconto }), ...(acrescimo === undefined ? {} : { acrescimo }) };
        await tx.update(itens).set({ ...valores, ...opcionais }).where(eq(itens.id, idEntrada));
        mantidos.add(idEntrada);
      } else {
        await tx.insert(itens).values({ ...valores, desconto: desconto ?? '0', acrescimo: acrescimo ?? false });
      }
    }

    const remover = [...existentes].filter((id) => !mantidos.has(id));
    if (remover.length > 0) await tx.delete(itens).where(inArray(itens.id, remover));
    if (existente.tipo === 'saida' && itensEntrada.length > 0) await recalcularDesconto(tx, transacaoId);
    return true;
  });
}

/**
 * Exclui uma transação do escopo (os itens vão junto, por cascata). Mesmas regras de edição: no
 * grupo, excluir a compra de outro membro exige "editar todas". Retorna false se a transação não
 * existir ou não pertencer ao escopo.
 */
export async function excluirTransacao(id: unknown, escopo: Escopo): Promise<boolean> {
  if (typeof id !== 'number' || !Number.isInteger(id)) throw new ErroValidacao('Transação sem id.');

  return db.transaction(async (tx) => {
    const [existente] = await tx
      .select({ autorId: transacoes.usuarioId })
      .from(transacoes)
      .where(and(eq(transacoes.id, id), transacoesDoEscopo(escopo)));
    if (!existente) return false;
    if (escopo.tipo === 'grupo' && (escopo.somenteLeitura || existente.autorId !== escopo.usuarioId)) {
      exigirPermissao(escopo, 'editarTodas');
    }
    await tx.delete(transacoes).where(eq(transacoes.id, id));
    return true;
  });
}

// ---------- Saldos das contas (agentes) ----------

/**
 * Saldo atual de cada conta do escopo, na ordem da lista: o saldo informado (0 se não houver) +
 * entradas e transferências recebidas − saídas e transferências enviadas. Com saldo informado,
 * só contam as movimentações com data posterior a ele (ou sem data). Para ex-membro, só as
 * transações visíveis (`transacoesDoEscopo`). A soma é feita em `numeric` no banco.
 */
export async function listarSaldos(escopo: Escopo): Promise<SaldoConta[]> {
  const linhas = await db
    .select({
      nome: agentes.nome,
      saldoInicialEm: agentes.saldoInicialEm,
      informado: sql<boolean>`${agentes.saldoInicial} is not null`,
      saldo: sql<string>`coalesce(${agentes.saldoInicial}, 0) + coalesce(sum(case
        when ${transacoes.tipo} = 'entrada' then ${transacoes.valorTotal}
        when ${transacoes.tipo} = 'transferencia' and ${transacoes.agenteDestinoId} = ${agentes.id} then ${transacoes.valorTotal}
        else -${transacoes.valorTotal}
      end), 0)`,
    })
    .from(agentes)
    .leftJoin(
      transacoes,
      and(
        or(eq(transacoes.agenteId, agentes.id), eq(transacoes.agenteDestinoId, agentes.id)),
        transacoesDoEscopo(escopo),
        or(isNull(agentes.saldoInicialEm), isNull(transacoes.dataEmissao), gt(transacoes.dataEmissao, agentes.saldoInicialEm)),
      ),
    )
    .where(doEscopo(agentes, escopo))
    .groupBy(agentes.id)
    .orderBy(asc(agentes.ordem), asc(agentes.id));

  return linhas.map((l) => ({
    nome: l.nome,
    saldo: numericParaBr(l.saldo, 2),
    saldoInformado: l.informado,
    referencia: l.saldoInicialEm ?? '',
  }));
}

/**
 * Grava o saldo da conta ao fim do dia `data` (ex.: copiado do extrato). Substitui o anterior;
 * só as movimentações depois dessa data passam a alterar o saldo. Aceita negativo (cartão,
 * cheque especial). Mesma permissão de editar as listas.
 */
export async function definirSaldoInicial(escopo: Escopo, nome: unknown, saldo: unknown, data: unknown): Promise<void> {
  exigirPermissao(escopo, 'gerenciarListas');
  const valor = brParaNumeric(saldo, 'saldo');
  if (valor === null) throw new ErroValidacao('Informe o saldo.');
  const dia = validarData(data);
  if (!dia) throw new ErroValidacao('Informe a data do saldo.');
  const nomeConta = texto(nome);
  const atualizados = await db
    .update(agentes)
    .set({ saldoInicial: valor, saldoInicialEm: dia })
    .where(and(doEscopo(agentes, escopo), eq(agentes.nome, nomeConta)))
    .returning({ id: agentes.id });
  if (atualizados.length === 0) throw new ErroValidacao(`Agente "${nomeConta}" não está cadastrado.`);
}

/** Como cada lista é chamada nas mensagens de erro. */
function rotuloDaLista(tabela: TabelaLista): string {
  return tabela === agentes ? 'conta' : tabela === categoriasEntrada ? 'categoria de entrada' : 'categoria';
}

/**
 * Renomeia um nome da lista no próprio registro (#140, #148): o `id` não muda, então itens,
 * entradas, transações, transferências, saldo e posição continuam ligados a ele. Renomear pelo
 * POST da lista apagaria o registro e criaria outro.
 */
export async function renomearNaLista(tabela: TabelaLista, escopo: Escopo, nomeAtual: unknown, nomeNovo: unknown): Promise<string> {
  exigirPermissao(escopo, 'gerenciarListas');
  const rotulo = rotuloDaLista(tabela);
  const atual = texto(nomeAtual);
  const novo = texto(nomeNovo);
  if (!novo) throw new ErroValidacao(`Informe o novo nome da ${rotulo}.`);
  if (novo.length > 100) throw new ErroValidacao(`O nome da ${rotulo} pode ter no máximo 100 caracteres.`);

  const linhas = await db.select({ id: tabela.id, nome: tabela.nome }).from(tabela).where(doEscopo(tabela, escopo));
  const linha = linhas.find((l) => l.nome === atual);
  if (!linha) throw new ErroValidacao(`A ${rotulo} "${atual}" não está cadastrada.`);
  if (novo === linha.nome) return novo;
  // Ignora maiúsculas e acentos, mas deixa corrigir a grafia do próprio nome ("mercado" → "Mercado").
  const outra = linhas.find((l) => l.id !== linha.id && mesmoNome(l.nome, novo));
  if (outra) throw new ErroValidacao(`Já existe a ${rotulo} "${outra.nome}".`);

  try {
    await db.update(tabela).set({ nome: novo }).where(eq(tabela.id, linha.id));
  } catch (error) {
    // Outra aba criou o mesmo nome entre a leitura e o update (violação de unicidade).
    const codigo = (error as { code?: string; cause?: { code?: string } }).code ?? (error as { cause?: { code?: string } }).cause?.code;
    if (codigo === '23505') throw new ErroValidacao(`Já existe a ${rotulo} "${novo}".`);
    throw error;
  }
  return novo;
}

export type ResumoNovasCategorias = {
  /** Contas pessoais e grupos ativos analisados. */
  donos: number;
  /** Donos que receberam pelo menos uma categoria, com os nomes acrescentados. */
  alterados: { dono: string; nomes: string[] }[];
};

/**
 * Acrescenta categorias às listas que ainda não as têm: todas as contas pessoais e todos os
 * grupos ativos (finalizados são histórico e ficam como estão). Entram antes de "Outros", se a
 * lista tiver "Outros"; senão, no fim. Nomes que o dono já tem são pulados, então rodar de novo
 * não duplica nada. Com `simular`, só calcula o que seria feito. Uso: script db:categorias-padrao.
 */
export async function acrescentarCategoriasAosExistentes(nomes: string[], simular: boolean): Promise<ResumoNovasCategorias> {
  const limpos = [...new Set(nomes.map((n) => n.trim()).filter(Boolean))];
  const contas = await db.select({ id: usuarios.id, nome: usuarios.nome, email: usuarios.email }).from(usuarios).orderBy(asc(usuarios.id));
  const gruposAtivos = await db
    .select({ id: grupos.id, nome: grupos.nome })
    .from(grupos)
    .where(isNull(grupos.finalizadoEm))
    .orderBy(asc(grupos.id));
  const donos: { rotulo: string; escopo: Escopo }[] = [
    ...contas.map((u) => ({ rotulo: `conta ${u.nome} <${u.email}>`, escopo: escopoPessoal(u.id) })),
    // Escopo "administrativo" do grupo: listas de grupo só usam `grupoId` (usuarioId não é lido).
    ...gruposAtivos.map((g) => ({
      rotulo: `grupo "${g.nome}"`,
      escopo: { tipo: 'grupo', usuarioId: 0, grupoId: g.id, privilegios: { podeRegistrar: true, podeEditarTodas: true, podeGerenciarListas: true, podeConvidar: true }, somenteLeitura: false, ate: null, nomeDono: '' } as Escopo,
    })),
  ];

  const alterados: ResumoNovasCategorias['alterados'] = [];
  for (const { rotulo, escopo } of donos) {
    await db.transaction(async (tx) => {
      const atuais = await tx
        .select({ id: categorias.id, nome: categorias.nome })
        .from(categorias)
        .where(doEscopo(categorias, escopo))
        .orderBy(asc(categorias.ordem), asc(categorias.id));
      const existentes = new Set(atuais.map((c) => c.nome));
      const faltando = limpos.filter((n) => !existentes.has(n));
      if (faltando.length === 0) return;
      alterados.push({ dono: rotulo, nomes: faltando });
      if (simular) return;

      // Nova ordem: as atuais com as novas encaixadas antes de "Outros" (ou no fim).
      const posOutros = atuais.findIndex((c) => c.nome === 'Outros');
      const corte = posOutros === -1 ? atuais.length : posOutros;
      const ordem = [...atuais.slice(0, corte).map((c) => c.nome), ...faltando, ...atuais.slice(corte).map((c) => c.nome)];

      await tx.insert(categorias).values(faltando.map((nome) => ({ ...donoDaLista(escopo), nome, ordem: ordem.indexOf(nome) })));
      for (const c of atuais) {
        await tx.update(categorias).set({ ordem: ordem.indexOf(c.nome) }).where(eq(categorias.id, c.id));
      }
    });
  }
  return { donos: donos.length, alterados };
}

export type ResumoAtribuicao = {
  categorias: { vinculadas: number; mescladas: number };
  agentes: { vinculados: number; mesclados: number };
  transacoes: number;
};

/**
 * Vincula ao usuário tudo o que não tem dono (dados anteriores à autenticação): categorias,
 * agentes e transações, numa única transação do banco. Se o usuário já tem uma categoria/agente
 * com o mesmo nome (ex.: as categorias padrão do cadastro), a linha sem dono é mesclada na dele:
 * itens/transações passam a apontar para a do usuário e a sem dono é apagada.
 */
export async function atribuirDadosSemDono(usuarioId: number): Promise<ResumoAtribuicao> {
  return db.transaction(async (tx) => {
    const cat = await atribuirListaSemDono(tx, categorias, usuarioId, async (de, para) => {
      await tx.update(itens).set({ categoriaId: para }).where(eq(itens.categoriaId, de));
    });
    const ag = await atribuirListaSemDono(tx, agentes, usuarioId, async (de, para) => {
      await tx.update(transacoes).set({ agenteId: para }).where(eq(transacoes.agenteId, de));
      await tx.update(transacoes).set({ agenteDestinoId: para }).where(eq(transacoes.agenteDestinoId, de));
    });
    const trans = await tx
      .update(transacoes)
      .set({ usuarioId })
      .where(and(isNull(transacoes.usuarioId), isNull(transacoes.grupoId)))
      .returning({ id: transacoes.id });
    return {
      categorias: { vinculadas: cat.vinculados, mescladas: cat.mesclados },
      agentes: { vinculados: ag.vinculados, mesclados: ag.mesclados },
      transacoes: trans.length,
    };
  });
}

async function atribuirListaSemDono(
  tx: Tx,
  tabela: TabelaLista,
  usuarioId: number,
  redirecionar: (idSemDono: number, idDoUsuario: number) => Promise<void>,
): Promise<{ vinculados: number; mesclados: number }> {
  const doUsuario = new Map(
    (await tx.select({ id: tabela.id, nome: tabela.nome }).from(tabela).where(doEscopo(tabela, escopoPessoal(usuarioId))))
      .map((l) => [l.nome, l.id]),
  );
  const [{ maior }] = await tx
    .select({ maior: sql<number>`coalesce(max(${tabela.ordem}), -1)::int` })
    .from(tabela)
    .where(doEscopo(tabela, escopoPessoal(usuarioId)));
  const semDono = await tx
    .select({ id: tabela.id, nome: tabela.nome })
    .from(tabela)
    .where(doEscopo(tabela, escopoPessoal(null)))
    .orderBy(asc(tabela.ordem), asc(tabela.id));

  let vinculados = 0;
  let mesclados = 0;
  for (const linha of semDono) {
    const existente = doUsuario.get(linha.nome);
    if (existente !== undefined) {
      await redirecionar(linha.id, existente);
      await tx.delete(tabela).where(eq(tabela.id, linha.id));
      mesclados++;
    } else {
      // Vai para o fim da lista do usuário, mantendo a ordem relativa antiga.
      await tx.update(tabela).set({ usuarioId, ordem: maior + 1 + vinculados }).where(eq(tabela.id, linha.id));
      vinculados++;
    }
  }
  return { vinculados, mesclados };
}

// ---------- Usuários / Sessões ----------

export type Usuario = { id: number; nome: string; email: string };

export function normalizarEmail(valor: unknown): string {
  return texto(valor).toLowerCase();
}

/** Cria a conta com as categorias padrão. `senhaHash` já vem calculado (lib/auth.ts); aqui só se valida nome e e-mail. */
function validarNome(nome: unknown): string {
  const nomeLimpo = texto(nome);
  if (!nomeLimpo) throw new ErroValidacao('Informe o nome.');
  if (nomeLimpo.length > 100) throw new ErroValidacao('Nome muito longo.');
  return nomeLimpo;
}

export async function criarUsuario(nome: unknown, email: unknown, senhaHash: string): Promise<Usuario> {
  const nomeLimpo = validarNome(nome);
  const emailLimpo = normalizarEmail(email);
  if (emailLimpo.length > 254 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(emailLimpo)) {
    throw new ErroValidacao('E-mail inválido.');
  }

  // Usuário e categorias padrão (de gasto e de entrada) juntos: não pode existir conta sem a lista inicial.
  return db.transaction(async (tx) => {
    const [criado] = await tx
      .insert(usuarios)
      .values({ nome: nomeLimpo, email: emailLimpo, senhaHash })
      .onConflictDoNothing({ target: usuarios.email })
      .returning({ id: usuarios.id, nome: usuarios.nome, email: usuarios.email });
    if (!criado) throw new ErroValidacao('E-mail já cadastrado.');
    await tx.insert(categorias).values(CATEGORIAS_PADRAO.map((nome, ordem) => ({ usuarioId: criado.id, nome, ordem })));
    await tx.insert(categoriasEntrada).values(CATEGORIAS_ENTRADA_PADRAO.map((nome, ordem) => ({ usuarioId: criado.id, nome, ordem })));
    return criado;
  });
}

export async function buscarUsuarioPorEmail(email: unknown) {
  const [usuario] = await db.select().from(usuarios).where(eq(usuarios.email, normalizarEmail(email)));
  return usuario ?? null;
}

export async function gravarSessao(tokenHash: string, usuarioId: number, expiraEm: Date): Promise<void> {
  await db.delete(sessoes).where(lte(sessoes.expiraEm, new Date()));
  await db.insert(sessoes).values({ tokenHash, usuarioId, expiraEm });
}

export async function apagarSessao(tokenHash: string): Promise<void> {
  await db.delete(sessoes).where(eq(sessoes.tokenHash, tokenHash));
}

/** Grupo escolhido como contexto na sessão (null = conta pessoal). */
export async function grupoAtivoDaSessao(tokenHash: string): Promise<number | null> {
  const [linha] = await db.select({ grupoAtivoId: sessoes.grupoAtivoId }).from(sessoes).where(eq(sessoes.tokenHash, tokenHash));
  return linha?.grupoAtivoId ?? null;
}

export async function definirGrupoAtivoDaSessao(tokenHash: string, grupoId: number | null): Promise<void> {
  await db.update(sessoes).set({ grupoAtivoId: grupoId }).where(eq(sessoes.tokenHash, tokenHash));
}

/** Usuário dono de uma sessão ainda válida, ou null. */
export async function usuarioDaSessao(tokenHash: string): Promise<Usuario | null> {
  const [linha] = await db
    .select({ id: usuarios.id, nome: usuarios.nome, email: usuarios.email })
    .from(sessoes)
    .innerJoin(usuarios, eq(sessoes.usuarioId, usuarios.id))
    .where(and(eq(sessoes.tokenHash, tokenHash), gt(sessoes.expiraEm, new Date())));
  return linha ?? null;
}

/** Troca o nome exibido da conta. */
export async function atualizarNome(usuarioId: number, nome: unknown): Promise<Usuario> {
  const [linha] = await db
    .update(usuarios)
    .set({ nome: validarNome(nome) })
    .where(eq(usuarios.id, usuarioId))
    .returning({ id: usuarios.id, nome: usuarios.nome, email: usuarios.email });
  return linha;
}

export async function buscarSenhaHash(usuarioId: number): Promise<string | null> {
  const [linha] = await db.select({ senhaHash: usuarios.senhaHash }).from(usuarios).where(eq(usuarios.id, usuarioId));
  return linha?.senhaHash ?? null;
}

export async function atualizarSenha(usuarioId: number, senhaHash: string): Promise<void> {
  await db.update(usuarios).set({ senhaHash }).where(eq(usuarios.id, usuarioId));
}

/** Apaga as sessões do usuário (todas, ou todas menos a de `excetoHash`); devolve quantas apagou. */
export async function apagarSessoesDoUsuario(usuarioId: number, excetoHash?: string): Promise<number> {
  const apagadas = await db
    .delete(sessoes)
    .where(and(eq(sessoes.usuarioId, usuarioId), excetoHash ? ne(sessoes.tokenHash, excetoHash) : undefined))
    .returning({ id: sessoes.id });
  return apagadas.length;
}

/** Sessões ainda válidas do usuário, sem contar a de `excetoHash`. */
export async function contarSessoes(usuarioId: number, excetoHash?: string): Promise<number> {
  const [linha] = await db
    .select({ n: count() })
    .from(sessoes)
    .where(
      and(
        eq(sessoes.usuarioId, usuarioId),
        gt(sessoes.expiraEm, new Date()),
        excetoHash ? ne(sessoes.tokenHash, excetoHash) : undefined,
      ),
    );
  return linha?.n ?? 0;
}

// ---------- Redefinição de senha ----------

/** Grava um link novo e invalida os anteriores ainda não usados do mesmo usuário. */
export async function gravarTokenRedefinicao(usuarioId: number, tokenHash: string, expiraEm: Date): Promise<void> {
  await db.transaction(async (tx) => {
    // Limpeza oportunista: links vencidos ou usados há mais de um dia não servem para nada.
    await tx.delete(tokensRedefinicao).where(lt(tokensRedefinicao.expiraEm, new Date(Date.now() - 24 * 60 * 60 * 1000)));
    await tx
      .update(tokensRedefinicao)
      .set({ usadoEm: new Date() })
      .where(and(eq(tokensRedefinicao.usuarioId, usuarioId), isNull(tokensRedefinicao.usadoEm)));
    await tx.insert(tokensRedefinicao).values({ usuarioId, tokenHash, expiraEm });
  });
}

/** Dono de um link de redefinição ainda válido (sem consumi-lo), ou null. */
export async function usuarioDoTokenRedefinicao(tokenHash: string): Promise<Usuario | null> {
  const [linha] = await db
    .select({ id: usuarios.id, nome: usuarios.nome, email: usuarios.email })
    .from(tokensRedefinicao)
    .innerJoin(usuarios, eq(tokensRedefinicao.usuarioId, usuarios.id))
    .where(
      and(
        eq(tokensRedefinicao.tokenHash, tokenHash),
        isNull(tokensRedefinicao.usadoEm),
        gt(tokensRedefinicao.expiraEm, new Date()),
      ),
    );
  return linha ?? null;
}

/**
 * Marca o link como usado se ainda valer (não usado e no prazo) e devolve o id do usuário; null
 * se não valer. Um único UPDATE, para dois pedidos simultâneos não usarem o mesmo link.
 */
export async function consumirTokenRedefinicao(tokenHash: string): Promise<number | null> {
  const [linha] = await db
    .update(tokensRedefinicao)
    .set({ usadoEm: new Date() })
    .where(
      and(
        eq(tokensRedefinicao.tokenHash, tokenHash),
        isNull(tokensRedefinicao.usadoEm),
        gt(tokensRedefinicao.expiraEm, new Date()),
      ),
    )
    .returning({ usuarioId: tokensRedefinicao.usuarioId });
  return linha?.usuarioId ?? null;
}

// ---------- Limite de tentativas ----------

export type TipoTentativa = 'login' | 'redefinicao';

export async function registrarTentativa(tipo: TipoTentativa, chaves: string[]): Promise<void> {
  if (chaves.length === 0) return;
  // Limpeza oportunista: nenhuma janela de contagem passa de um dia.
  await db.delete(tentativasAuth).where(lt(tentativasAuth.criadoEm, new Date(Date.now() - 24 * 60 * 60 * 1000)));
  await db.insert(tentativasAuth).values(chaves.map((chave) => ({ tipo, chave })));
}

/** Tentativas desde `desde`, com a mais antiga (para calcular quando o bloqueio acaba). */
export async function contarTentativas(
  tipo: TipoTentativa,
  chave: string,
  desde: Date,
): Promise<{ total: number; maisAntiga: Date | null }> {
  const [linha] = await db
    .select({ total: count(), maisAntiga: sql<Date | null>`min(${tentativasAuth.criadoEm})`.mapWith(tentativasAuth.criadoEm) })
    .from(tentativasAuth)
    .where(and(eq(tentativasAuth.tipo, tipo), eq(tentativasAuth.chave, chave), gt(tentativasAuth.criadoEm, desde)));
  return { total: linha?.total ?? 0, maisAntiga: linha?.maisAntiga ?? null };
}

export async function limparTentativas(tipo: TipoTentativa, chave: string): Promise<void> {
  await db.delete(tentativasAuth).where(and(eq(tentativasAuth.tipo, tipo), eq(tentativasAuth.chave, chave)));
}

// ---------- Helpers de entrada ----------

type Objeto = Record<string, unknown>;

function exigirObjeto(valor: unknown, nome: string): Objeto {
  if (!valor || typeof valor !== 'object' || Array.isArray(valor)) throw new ErroValidacao(`Formato de ${nome} inválido.`);
  return valor as Objeto;
}

function exigirItens(valor: unknown): Objeto[] {
  if (valor === undefined || valor === null) return [];
  if (!Array.isArray(valor)) throw new ErroValidacao('"items" deve ser uma lista.');
  return valor.map((i) => exigirObjeto(i, 'item'));
}

function texto(valor: unknown): string {
  return typeof valor === 'string' ? valor.trim() : valor === undefined || valor === null ? '' : String(valor).trim();
}

type TipoTransacao = 'saida' | 'entrada' | 'transferencia';

function lerTipo(valor: unknown): TipoTransacao {
  if (valor === undefined || valor === null || valor === '' || valor === 'saida') return 'saida';
  if (valor === 'entrada' || valor === 'transferencia') return valor;
  throw new ErroValidacao('"tipo" deve ser "saida", "entrada" ou "transferencia".');
}

/**
 * Entrada e transferência não têm itens e precisam de valor maior que zero. Entrada precisa de
 * descrição; transferência, de contas de origem e destino diferentes (a descrição é opcional).
 */
function validarTipo(tipo: TipoTransacao, p: Objeto, itensEntrada: Objeto[]): void {
  if (tipo === 'saida') return;
  const nome = tipo === 'entrada' ? 'Entrada' : 'Transferência';
  if (itensEntrada.length > 0) throw new ErroValidacao(`${nome} não tem itens.`);
  if (tipo === 'entrada' && !texto(p.estabelecimento)) throw new ErroValidacao('Descreva a entrada.');
  if (tipo === 'transferencia') {
    const origem = texto(p.agenteOrigem);
    const destino = texto(p.agenteDestino);
    if (!origem || !destino) throw new ErroValidacao('Escolha a conta de origem e a de destino.');
    if (origem === destino) throw new ErroValidacao('A conta de origem e a de destino precisam ser diferentes.');
  }
  const valor = brParaNumeric(p.valorTotal, 'valorTotal');
  if (valor === null || Number(valor) <= 0) throw new ErroValidacao(`O valor da ${nome.toLowerCase()} precisa ser maior que zero.`);
}

/** Id do agente do escopo com esse nome; '' = nenhum (null); nome desconhecido → erro. */
async function resolverAgente(tx: Tx, nome: string, escopo: Escopo): Promise<number | null> {
  if (!nome) return null;
  const [agente] = await tx
    .select({ id: agentes.id })
    .from(agentes)
    .where(and(doEscopo(agentes, escopo), eq(agentes.nome, nome)));
  if (!agente) throw new ErroValidacao(`Agente "${nome}" não está cadastrado.`);
  return agente.id;
}

async function lerCabecalho(tx: Tx, p: Objeto, escopo: Escopo, tipo: TipoTransacao) {
  const agenteId = await resolverAgente(tx, texto(p.agenteOrigem), escopo);
  // Conta de destino só existe em transferências.
  const agenteDestinoId = tipo === 'transferencia' ? await resolverAgente(tx, texto(p.agenteDestino), escopo) : null;

  // Categoria de entrada só vale para entradas; numa saída, a categoria fica nos itens.
  const nomeCategoriaEntrada = tipo === 'entrada' ? texto(p.categoriaEntrada) : '';
  let categoriaEntradaId: number | null = null;
  if (nomeCategoriaEntrada) {
    const [categoria] = await tx
      .select({ id: categoriasEntrada.id })
      .from(categoriasEntrada)
      .where(and(doEscopo(categoriasEntrada, escopo), eq(categoriasEntrada.nome, nomeCategoriaEntrada)));
    if (!categoria) throw new ErroValidacao(`Categoria de entrada "${nomeCategoriaEntrada}" não está cadastrada.`);
    categoriaEntradaId = categoria.id;
  }

  const dataEmissao = validarData(p.dataEmissao);
  const mesReferencia = validarMes(p.mesReferencia);

  return {
    chaveAcesso: (tipo === 'saida' && texto(p.chaveAcesso)) || null,
    estabelecimento: texto(p.estabelecimento),
    valorTotal: brParaNumeric(p.valorTotal, 'valorTotal') ?? '0',
    desconto: (tipo === 'saida' && brParaNumeric(p.desconto, 'desconto')) || '0',
    dataEmissao,
    horaEmissao: validarHora(p.horaEmissao),
    // Igual ao mês da nota = sem referência própria (null), para continuar seguindo a data.
    mesReferencia: mesReferencia && mesReferencia !== dataEmissao?.substring(0, 7) ? mesReferencia : null,
    agenteId,
    agenteDestinoId,
    categoriaEntradaId,
  };
}

/** Mapeia nome → id das categorias do escopo usadas pelos itens; erro se alguma não estiver cadastrada. */
async function resolverCategorias(tx: Tx, itensEntrada: Objeto[], escopo: Escopo): Promise<Map<string, number>> {
  const nomes = [...new Set(itensEntrada.map((i) => texto(i.categoria)).filter(Boolean))];
  if (nomes.length === 0) return new Map();

  const linhas = await tx
    .select({ id: categorias.id, nome: categorias.nome })
    .from(categorias)
    .where(and(doEscopo(categorias, escopo), inArray(categorias.nome, nomes)));
  const mapa = new Map(linhas.map((l) => [l.nome, l.id]));
  const faltando = nomes.filter((n) => !mapa.has(n));
  if (faltando.length > 0) {
    throw new ErroValidacao(`Categoria(s) não cadastrada(s): ${faltando.join(', ')}`);
  }
  return mapa;
}

/**
 * O desconto da compra com itens é sempre a soma dos descontos dos itens (#152): o do cabeçalho
 * enviado pelo cliente só vale para saída sem itens.
 */
async function recalcularDesconto(tx: Tx, transacaoId: number): Promise<void> {
  await tx
    .update(transacoes)
    .set({ desconto: sql`(select coalesce(sum(${itens.desconto}), 0) from ${itens} where ${itens.transacaoId} = ${transacaoId})` })
    .where(eq(transacoes.id, transacaoId));
}

/** 12345 → "123.45" (centavos → numeric do Postgres). */
const centavosParaNumeric = (c: number) => `${Math.floor(c / 100)}.${String(c % 100).padStart(2, '0')}`;

/** Acréscimo da nota (#153): ausente = undefined (mantém/false); senão precisa ser booleano. */
function lerAcrescimoItem(i: Objeto): boolean | undefined {
  if (!('acrescimo' in i) || i.acrescimo === undefined) return undefined;
  if (typeof i.acrescimo !== 'boolean') throw new ErroValidacao('Campo "acrescimo" do item inválido.');
  return i.acrescimo;
}

/**
 * Desconto do item: ausente = undefined (mantém/zero); precisa ficar entre 0 e o valor do item.
 * O item de acréscimo não tem desconto.
 */
function lerDescontoItem(i: Objeto, vlTotal: string, acrescimo: boolean | undefined): string | undefined {
  if (acrescimo) return '0';
  if (!('desconto' in i)) return undefined;
  const desconto = brParaNumeric(i.desconto, 'desconto') ?? '0';
  const c = centavosDe(numericParaBr(desconto, 2));
  if (c < 0) throw new ErroValidacao('O desconto do item não pode ser negativo.');
  if (c > centavosDe(numericParaBr(vlTotal, 2))) {
    throw new ErroValidacao(`O desconto de "${texto(i.descricao)}" é maior que o valor do item.`);
  }
  return desconto;
}

function lerItem(i: Objeto, ordem: number, transacaoId: number, categoriaIds: Map<string, number>) {
  const nomeCategoria = texto(i.categoria);
  const vlTotal = brParaNumeric(i.vlTotal, 'vlTotal') ?? '0';
  const acrescimo = lerAcrescimoItem(i);
  return {
    transacaoId,
    ordem,
    codigo: texto(i.codigo) || null,
    descricao: texto(i.descricao),
    qtd: brParaNumeric(i.qtd, 'qtd') ?? '1',
    un: texto(i.un) || 'UN',
    vlUnit: brParaNumeric(i.vlUnit, 'vlUnit') ?? '0',
    vlTotal,
    desconto: lerDescontoItem(i, vlTotal, acrescimo),
    acrescimo,
    categoriaId: nomeCategoria ? categoriaIds.get(nomeCategoria)! : null,
  };
}
