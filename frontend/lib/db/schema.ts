import { type AnyPgColumn, bigint, boolean, char, date, index, integer, numeric, pgTable, serial, text, time, timestamp, unique, uniqueIndex } from 'drizzle-orm/pg-core';
import { sql } from 'drizzle-orm';

// Listas editáveis pela UI (/categorias e /agentes), uma por dono. O dono é um usuário
// (lista pessoal: `usuario_id` preenchido, `grupo_id` null) ou um grupo (`grupo_id` preenchido,
// `usuario_id` null). Os dois null = dado anterior à autenticação, ainda não atribuído
// (`pnpm db:atribuir`). `ordem` preserva a ordem definida pelo dono. O nome é único por dono;
// NULLS NOT DISTINCT faz os nulls contarem como iguais nessa unicidade.
export const categorias = pgTable(
  'categorias',
  {
    id: serial('id').primaryKey(),
    usuarioId: integer('usuario_id').references(() => usuarios.id, { onDelete: 'cascade' }),
    grupoId: integer('grupo_id').references((): AnyPgColumn => grupos.id, { onDelete: 'cascade' }),
    nome: text('nome').notNull(),
    ordem: integer('ordem').notNull().default(0),
  },
  (t) => [
    unique('categorias_dono_nome_unique').on(t.usuarioId, t.grupoId, t.nome).nullsNotDistinct(),
    index('categorias_usuario_id_idx').on(t.usuarioId),
    index('categorias_grupo_id_idx').on(t.grupoId),
  ],
);

// Categorias das entradas (salário, reembolso…), separadas das de gasto: os itens de compra usam
// `categorias`; a entrada guarda a sua em `transacoes.categoria_entrada_id`. Mesmo dono e regras.
export const categoriasEntrada = pgTable(
  'categorias_entrada',
  {
    id: serial('id').primaryKey(),
    usuarioId: integer('usuario_id').references(() => usuarios.id, { onDelete: 'cascade' }),
    grupoId: integer('grupo_id').references((): AnyPgColumn => grupos.id, { onDelete: 'cascade' }),
    nome: text('nome').notNull(),
    ordem: integer('ordem').notNull().default(0),
  },
  (t) => [
    unique('categorias_entrada_dono_nome_unique').on(t.usuarioId, t.grupoId, t.nome).nullsNotDistinct(),
    index('categorias_entrada_usuario_id_idx').on(t.usuarioId),
    index('categorias_entrada_grupo_id_idx').on(t.grupoId),
  ],
);

export const agentes = pgTable(
  'agentes',
  {
    id: serial('id').primaryKey(),
    usuarioId: integer('usuario_id').references(() => usuarios.id, { onDelete: 'cascade' }),
    grupoId: integer('grupo_id').references((): AnyPgColumn => grupos.id, { onDelete: 'cascade' }),
    nome: text('nome').notNull(),
    ordem: integer('ordem').notNull().default(0),
    // Saldo da conta ao fim do dia `saldo_inicial_em`, informado pelo usuário (ex.: do extrato).
    // O saldo atual soma a ele as movimentações com data posterior. Null = saldo não informado.
    saldoInicial: numeric('saldo_inicial', { precision: 12, scale: 2 }),
    saldoInicialEm: date('saldo_inicial_em', { mode: 'string' }),
  },
  (t) => [
    unique('agentes_dono_nome_unique').on(t.usuarioId, t.grupoId, t.nome).nullsNotDistinct(),
    index('agentes_usuario_id_idx').on(t.usuarioId),
    index('agentes_grupo_id_idx').on(t.grupoId),
  ],
);

// Contas de acesso. `email` é gravado normalizado (minúsculas, sem espaços); `senhaHash` é bcrypt.
export const usuarios = pgTable('usuarios', {
  id: serial('id').primaryKey(),
  nome: text('nome').notNull(),
  email: text('email').notNull().unique(),
  senhaHash: text('senha_hash').notNull(),
  // Objetivo do usuário com as categorias (ex.: "separar o essencial do supérfluo"), definido em
  // /categorias. Vai no prompt da IA para orientar sugestões de categorias novas. '' = não definido.
  objetivo: text('objetivo').notNull().default(''),
  criadoEm: timestamp('criado_em', { withTimezone: true }).notNull().defaultNow(),
});

// Sessões de login. O cookie guarda o token aleatório; aqui fica só o SHA-256 dele.
export const sessoes = pgTable(
  'sessoes',
  {
    id: serial('id').primaryKey(),
    tokenHash: text('token_hash').notNull().unique(),
    usuarioId: integer('usuario_id')
      .notNull()
      .references(() => usuarios.id, { onDelete: 'cascade' }),
    expiraEm: timestamp('expira_em', { withTimezone: true }).notNull(),
    // Contexto escolhido nesta sessão: null = conta pessoal; senão, o grupo que as telas mostram.
    grupoAtivoId: integer('grupo_ativo_id').references((): AnyPgColumn => grupos.id, { onDelete: 'set null' }),
    criadoEm: timestamp('criado_em', { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [index('sessoes_usuario_id_idx').on(t.usuarioId)],
);

// Links de redefinição de senha ("esqueci minha senha"). O e-mail leva o token aleatório; aqui fica
// só o SHA-256 dele. Uso único (`usado_em`) e prazo curto (`expira_em`).
export const tokensRedefinicao = pgTable(
  'tokens_redefinicao',
  {
    id: serial('id').primaryKey(),
    usuarioId: integer('usuario_id')
      .notNull()
      .references(() => usuarios.id, { onDelete: 'cascade' }),
    tokenHash: text('token_hash').notNull().unique(),
    expiraEm: timestamp('expira_em', { withTimezone: true }).notNull(),
    usadoEm: timestamp('usado_em', { withTimezone: true }),
    criadoEm: timestamp('criado_em', { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [index('tokens_redefinicao_usuario_id_idx').on(t.usuarioId)],
);

// Limite de tentativas: falhas de login e pedidos de redefinição, por e-mail ou por IP
// (`chave` = e-mail normalizado ou "ip:<endereço>"). Contadas numa janela de tempo recente.
export const tentativasAuth = pgTable(
  'tentativas_auth',
  {
    id: serial('id').primaryKey(),
    tipo: text('tipo', { enum: ['login', 'redefinicao'] }).notNull(),
    chave: text('chave').notNull(),
    criadoEm: timestamp('criado_em', { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [index('tentativas_auth_tipo_chave_idx').on(t.tipo, t.chave, t.criadoEm)],
);

export const transacoes = pgTable('transacoes', {
  id: bigint('id', { mode: 'number' }).primaryKey().generatedAlwaysAsIdentity(),
  // 'saida' = compra/gasto (com itens); 'entrada' = dinheiro recebido (sem itens, valor em
  // `valor_total`, categoria em `categoria_entrada_id`); 'transferencia' = dinheiro movido entre
  // contas próprias (sem itens, de `agente_id` para `agente_destino_id`; fora das análises de gasto
  // e de entrada). Não muda depois de registrada.
  tipo: text('tipo', { enum: ['saida', 'entrada', 'transferencia'] }).notNull().default('saida'),
  chaveAcesso: text('chave_acesso'),
  estabelecimento: text('estabelecimento').notNull().default(''),
  valorTotal: numeric('valor_total', { precision: 12, scale: 2 }).notNull().default('0'),
  // Soma dos descontos dos itens (saída com itens); `valor_total` é o valor pago, já com desconto.
  desconto: numeric('desconto', { precision: 12, scale: 2 }).notNull().default('0'),
  dataEmissao: date('data_emissao', { mode: 'string' }),
  horaEmissao: time('hora_emissao'),
  // Mês a que a compra se refere ("AAAA-MM"), para contar nas análises de outro mês (ex.: conta de
  // dezembro paga em 30/11). Null = mês de `data_emissao`.
  mesReferencia: char('mes_referencia', { length: 7 }),
  // Só entradas. Remover a categoria da lista deixa a entrada sem categoria.
  categoriaEntradaId: integer('categoria_entrada_id').references(() => categoriasEntrada.id, { onDelete: 'set null' }),
  // Remover um agente da lista não apaga as transações; elas ficam sem agente. Na entrada, é a
  // conta onde o dinheiro caiu; na transferência, a conta de origem.
  agenteId: integer('agente_id').references(() => agentes.id, { onDelete: 'set null' }),
  // Só transferências: a conta que recebeu. Remover a conta deixa esse lado vazio.
  agenteDestinoId: integer('agente_destino_id').references(() => agentes.id, { onDelete: 'set null' }),
  // Quem registrou a transação. Null = transação anterior à autenticação, ainda não atribuída
  // (ver `pnpm db:atribuir`).
  usuarioId: integer('usuario_id').references(() => usuarios.id, { onDelete: 'set null' }),
  // Grupo dono da transação; null = transação da conta pessoal de `usuario_id`.
  grupoId: integer('grupo_id').references((): AnyPgColumn => grupos.id, { onDelete: 'cascade' }),
  criadoEm: timestamp('criado_em', { withTimezone: true }).notNull().defaultNow(),
}, (t) => [index('transacoes_usuario_id_idx').on(t.usuarioId), index('transacoes_grupo_id_idx').on(t.grupoId)]);

export const itens = pgTable(
  'itens',
  {
    id: bigint('id', { mode: 'number' }).primaryKey().generatedAlwaysAsIdentity(),
    transacaoId: bigint('transacao_id', { mode: 'number' })
      .notNull()
      .references(() => transacoes.id, { onDelete: 'cascade' }),
    ordem: integer('ordem').notNull().default(0),
    codigo: text('codigo'),
    descricao: text('descricao').notNull(),
    qtd: numeric('qtd', { precision: 15, scale: 4 }).notNull().default('1'),
    un: text('un').notNull().default('UN'),
    vlUnit: numeric('vl_unit', { precision: 21, scale: 10 }).notNull().default('0'),
    // Valor bruto do item (como na nota); o que conta nas análises é `vl_total − desconto`.
    vlTotal: numeric('vl_total', { precision: 12, scale: 2 }).notNull().default('0'),
    // Parte do desconto da nota que cabe a este item (0 ≤ desconto ≤ vl_total). A soma dos itens é
    // `transacoes.desconto` (o repositório recalcula). A SEFAZ só traz o total: ele é rateado (#152).
    desconto: numeric('desconto', { precision: 12, scale: 2 }).notNull().default('0'),
    // Item sintético com o que a nota cobrou além dos itens (taxa de serviço, frete…; #153): entra
    // nas análises por categoria, fica fora das de produto e não recebe desconto.
    acrescimo: boolean('acrescimo').notNull().default(false),
    // null = item ainda não categorizado (aparece em /categorizar).
    // Remover uma categoria da lista devolve seus itens para "não categorizado".
    categoriaId: integer('categoria_id').references(() => categorias.id, { onDelete: 'set null' }),
  },
  (t) => [index('itens_transacao_id_idx').on(t.transacaoId), index('itens_categoria_id_idx').on(t.categoriaId)],
);

// Grupos de finanças compartilhadas (família, casal…). Têm transações, categorias, fontes pagadoras
// e objetivo próprios. O host gerencia membros e privilégios e pode transferir o papel; se ele sair
// sem transferir, o grupo é finalizado (`finalizado_em`) e fica somente leitura para todos.
export const grupos = pgTable('grupos', {
  id: serial('id').primaryKey(),
  nome: text('nome').notNull(),
  hostId: integer('host_id').references(() => usuarios.id, { onDelete: 'set null' }),
  // Código para entrar no grupo; o host pode gerar outro (o antigo deixa de valer).
  codigoConvite: text('codigo_convite').notNull().unique(),
  objetivo: text('objetivo').notNull().default(''),
  criadoEm: timestamp('criado_em', { withTimezone: true }).notNull().defaultNow(),
  finalizadoEm: timestamp('finalizado_em', { withTimezone: true }),
});

// Participação de um usuário num grupo (o host também tem a sua linha). Ver é sempre permitido;
// os demais privilégios são dados pelo host. Quem sai (`saiu_em`) mantém acesso somente leitura
// ao que foi registrado até essa data.
export const membrosGrupo = pgTable(
  'membros_grupo',
  {
    id: serial('id').primaryKey(),
    grupoId: integer('grupo_id')
      .notNull()
      .references(() => grupos.id, { onDelete: 'cascade' }),
    usuarioId: integer('usuario_id')
      .notNull()
      .references(() => usuarios.id, { onDelete: 'cascade' }),
    podeRegistrar: boolean('pode_registrar').notNull().default(true),
    podeEditarTodas: boolean('pode_editar_todas').notNull().default(false),
    podeGerenciarListas: boolean('pode_gerenciar_listas').notNull().default(false),
    podeConvidar: boolean('pode_convidar').notNull().default(false),
    entrouEm: timestamp('entrou_em', { withTimezone: true }).notNull().defaultNow(),
    saiuEm: timestamp('saiu_em', { withTimezone: true }),
  },
  (t) => [unique('membros_grupo_grupo_usuario_unique').on(t.grupoId, t.usuarioId), index('membros_grupo_usuario_id_idx').on(t.usuarioId)],
);

// Pedido de um membro ao(à) dono(a) por um privilégio que faltou (#134). `permissao` é uma das
// chaves de `PERMISSOES` (lib/permissoes.ts). Só pode haver um pedido pendente por membro e
// permissão (índice único parcial); respondido (concedido/recusado), o membro pode pedir de novo.
// Ao sair ou ser removido, os pedidos pendentes do membro são apagados.
export const pedidosPermissao = pgTable(
  'pedidos_permissao',
  {
    id: serial('id').primaryKey(),
    grupoId: integer('grupo_id')
      .notNull()
      .references(() => grupos.id, { onDelete: 'cascade' }),
    usuarioId: integer('usuario_id')
      .notNull()
      .references(() => usuarios.id, { onDelete: 'cascade' }),
    permissao: text('permissao').notNull(),
    // 'pendente' | 'concedido' | 'recusado'
    status: text('status').notNull().default('pendente'),
    criadoEm: timestamp('criado_em', { withTimezone: true }).notNull().defaultNow(),
    respondidoEm: timestamp('respondido_em', { withTimezone: true }),
  },
  (t) => [
    uniqueIndex('pedidos_permissao_pendente_unique')
      .on(t.grupoId, t.usuarioId, t.permissao)
      .where(sql`${t.status} = 'pendente'`),
    index('pedidos_permissao_grupo_status_idx').on(t.grupoId, t.status),
  ],
);
