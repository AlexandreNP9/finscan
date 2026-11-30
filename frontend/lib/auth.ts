import 'server-only';
import { createHash, randomBytes } from 'node:crypto';
import { cookies, headers } from 'next/headers';
import bcrypt from 'bcryptjs';
import {
  apagarSessao,
  apagarSessoesDoUsuario,
  atualizarSenha,
  buscarSenhaHash,
  buscarUsuarioPorEmail,
  consumirTokenRedefinicao,
  usuarioDoTokenRedefinicao,
  contarSessoes,
  contarTentativas,
  definirGrupoAtivoDaSessao,
  escopoPessoal,
  gravarSessao,
  gravarTokenRedefinicao,
  grupoAtivoDaSessao,
  limparTentativas,
  normalizarEmail,
  registrarTentativa,
  usuarioDaSessao,
  type Escopo,
  type TipoTentativa,
  type Usuario,
} from './db/repositorio';
import { ErroValidacao } from './db/formato';
import { avaliarSenha, TAMANHO_MAXIMO_SENHA, TAMANHO_MINIMO_SENHA } from './senha';
import { enviarEmail, smtpConfigurado } from './email';
import { buscarParticipacao, contarPedidosParaDono, listarGruposDoUsuario, meusPedidosPendentes, privilegiosEfetivos, type Privilegios } from './db/grupos';

// Sessões ficam no banco: o cookie (HTTP-only) carrega um token aleatório e a tabela `sessoes`
// guarda só o SHA-256 dele. Assim o logout revoga a sessão e não é preciso nenhum segredo no .env.
// A checagem otimista (cookie presente) é feita em proxy.ts; a validação real é `exigirUsuario()`.

export const COOKIE_SESSAO = 'finscan_sessao';
const DURACAO_SESSAO_MS = 30 * 24 * 60 * 60 * 1000; // 30 dias
const CUSTO_BCRYPT = 12;
const VALIDADE_LINK_REDEFINICAO_MS = 60 * 60 * 1000; // 1 hora

// Limites de tentativas: [máximo, janela em ms]. Contam falhas de login e pedidos de redefinição.
const MINUTO = 60 * 1000;
const LIMITES: Record<TipoTentativa, { email: number; ip: number; janela: number }> = {
  login: { email: 5, ip: 20, janela: 15 * MINUTO },
  redefinicao: { email: 3, ip: 10, janela: 60 * MINUTO },
};

// Hash usado quando o e-mail não existe, para o login levar o mesmo tempo nos dois casos.
// Calculado na primeira tentativa de login, não na importação do módulo.
let hashFicticio: Promise<string> | undefined;
const obterHashFicticio = () => (hashFicticio ??= bcrypt.hash('senha-que-ninguem-usa', CUSTO_BCRYPT));

export class ErroNaoAutenticado extends Error {
  constructor(mensagem = 'Não autenticado') {
    super(mensagem);
  }
}

/** Limite de tentativas atingido (→ 429 em respostaDeErro, com Retry-After). */
export class ErroMuitasTentativas extends Error {
  constructor(public segundos: number) {
    super(`Muitas tentativas. Tente de novo em ${Math.max(1, Math.ceil(segundos / 60))} min.`);
  }
}

function hashToken(token: string): string {
  return createHash('sha256').update(token).digest('hex');
}

/**
 * Valida e gera o hash da senha. Recusa as muito fracas (lib/senha.ts); `pessoal` (nome/e-mail)
 * serve para recusar senhas baseadas neles.
 */
export async function hashSenha(senha: unknown, pessoal: { nome?: unknown; email?: unknown } = {}): Promise<string> {
  if (typeof senha !== 'string' || senha.length < TAMANHO_MINIMO_SENHA) {
    throw new ErroValidacao(`A senha deve ter pelo menos ${TAMANHO_MINIMO_SENHA} caracteres.`);
  }
  if (Buffer.byteLength(senha, 'utf8') > TAMANHO_MAXIMO_SENHA) {
    throw new ErroValidacao(`A senha deve ter no máximo ${TAMANHO_MAXIMO_SENHA} caracteres.`);
  }
  const avaliacao = avaliarSenha(senha, {
    nome: typeof pessoal.nome === 'string' ? pessoal.nome : undefined,
    email: typeof pessoal.email === 'string' ? pessoal.email : undefined,
  });
  if (avaliacao.nivel === 0) throw new ErroValidacao(avaliacao.dicas[0] ?? 'Senha muito fraca.');
  return bcrypt.hash(senha, CUSTO_BCRYPT);
}

/** IP do cliente: o primeiro de `x-forwarded-for` (túneis/proxy), senão desconhecido. */
async function ipDaRequisicao(): Promise<string> {
  const h = await headers();
  return h.get('x-forwarded-for')?.split(',')[0].trim() || h.get('x-real-ip') || 'desconhecido';
}

/** Chaves contadas no limite: o e-mail (se informado) e o IP. */
async function chavesDeTentativa(email: string): Promise<{ email: string | null; ip: string }> {
  return { email: email || null, ip: `ip:${await ipDaRequisicao()}` };
}

/** Lança ErroMuitasTentativas se o e-mail ou o IP já tiver atingido o limite na janela. */
async function verificarLimite(tipo: TipoTentativa, chaves: { email: string | null; ip: string }): Promise<void> {
  const { janela, ...maximos } = LIMITES[tipo];
  const desde = new Date(Date.now() - janela);
  for (const [chave, maximo] of [[chaves.email, maximos.email], [chaves.ip, maximos.ip]] as const) {
    if (!chave) continue;
    const { total, maisAntiga } = await contarTentativas(tipo, chave, desde);
    if (total >= maximo) {
      const liberaEm = (maisAntiga?.getTime() ?? Date.now()) + janela;
      throw new ErroMuitasTentativas(Math.max(1, Math.round((liberaEm - Date.now()) / 1000)));
    }
  }
}

function listaDeChaves(chaves: { email: string | null; ip: string }): string[] {
  return chaves.email ? [chaves.email, chaves.ip] : [chaves.ip];
}

/**
 * Confere e-mail e senha; lança ErroNaoAutenticado com mensagem genérica se não baterem, ou
 * ErroMuitasTentativas depois de muitas falhas seguidas para o mesmo e-mail ou IP.
 */
export async function autenticar(email: unknown, senha: unknown): Promise<Usuario> {
  const chaves = await chavesDeTentativa(normalizarEmail(email));
  await verificarLimite('login', chaves);

  const usuario = await buscarUsuarioPorEmail(email);
  const senhaTexto = typeof senha === 'string' ? senha : '';
  const confere = await bcrypt.compare(senhaTexto, usuario?.senhaHash ?? (await obterHashFicticio()));
  if (!usuario || !confere) {
    await registrarTentativa('login', listaDeChaves(chaves));
    throw new ErroNaoAutenticado('E-mail ou senha inválidos.');
  }
  if (chaves.email) await limparTentativas('login', chaves.email);
  return { id: usuario.id, nome: usuario.nome, email: usuario.email };
}

/** Cookie `secure` só quando a requisição chegou por HTTPS (túneis); em http://localhost não. */
async function requisicaoHttps(): Promise<boolean> {
  const h = await headers();
  const proto = h.get('x-forwarded-proto')?.split(',')[0].trim();
  return proto === 'https';
}

export async function criarSessao(usuarioId: number): Promise<void> {
  const token = randomBytes(32).toString('base64url');
  const expiraEm = new Date(Date.now() + DURACAO_SESSAO_MS);
  await gravarSessao(hashToken(token), usuarioId, expiraEm);

  (await cookies()).set(COOKIE_SESSAO, token, {
    httpOnly: true,
    sameSite: 'lax',
    secure: await requisicaoHttps(),
    path: '/',
    expires: expiraEm,
  });
}

// ---------- Recuperação de conta e ajustes da conta ----------

/**
 * Endereço do app para o link do e-mail. Com SMTP configurado, exige `URL_PUBLICA`: montar o link a
 * partir do cabeçalho Host deixaria quem forja esse cabeçalho receber o token da vítima.
 */
export async function urlPublica(): Promise<string> {
  const configurada = process.env.URL_PUBLICA?.trim().replace(/\/+$/, '');
  if (configurada) return configurada;
  if (smtpConfigurado()) {
    throw new Error('URL_PUBLICA não definida: necessária para enviar links por e-mail.');
  }
  const h = await headers();
  const host = h.get('x-forwarded-host') ?? h.get('host') ?? 'localhost:3000';
  return `${(await requisicaoHttps()) ? 'https' : 'http'}://${host}`;
}

/**
 * Parte síncrona de "esqueci minha senha": aplica o limite (3 por e-mail e 10 por IP por hora) e
 * registra o pedido. Devolve a função que gera o link e envia o e-mail, para a rota rodar com
 * `after()`: assim a resposta leva o mesmo tempo exista a conta ou não.
 */
export async function solicitarRedefinicao(email: unknown): Promise<() => Promise<void>> {
  const emailLimpo = normalizarEmail(email);
  if (!emailLimpo) throw new ErroValidacao('Informe o e-mail.');
  const chaves = await chavesDeTentativa(emailLimpo);
  await verificarLimite('redefinicao', chaves);
  await registrarTentativa('redefinicao', listaDeChaves(chaves));
  // Lidos agora: dentro de after() o cabeçalho ainda existe, mas assim o link não depende disso.
  const base = await urlPublica().catch((erro: unknown) => erro as Error);

  return async () => {
    try {
      const usuario = await buscarUsuarioPorEmail(emailLimpo);
      if (!usuario) {
        console.info('Pedido de redefinição para e-mail sem conta; nada enviado.');
        return;
      }
      if (base instanceof Error) throw base;
      const token = randomBytes(32).toString('base64url');
      await gravarTokenRedefinicao(usuario.id, hashToken(token), new Date(Date.now() + VALIDADE_LINK_REDEFINICAO_MS));
      const link = `${base}/redefinir-senha?token=${token}`;
      await enviarEmail({
        para: usuario.email,
        assunto: 'FinScan: redefinição de senha',
        texto:
          `Olá, ${usuario.nome}.\n\nRecebemos um pedido para redefinir a senha da sua conta no FinScan. ` +
          `Para escolher uma senha nova, abra o link abaixo (válido por 1 hora e só uma vez):\n\n${link}\n\n` +
          'Se não foi você, ignore este e-mail: sua senha continua a mesma.',
        html:
          `<p>Olá, ${escaparHtml(usuario.nome)}.</p>` +
          '<p>Recebemos um pedido para redefinir a senha da sua conta no FinScan. ' +
          'Para escolher uma senha nova, clique no link abaixo (válido por 1 hora e só uma vez):</p>' +
          `<p><a href="${link}">Redefinir minha senha</a></p>` +
          '<p>Se não foi você, ignore este e-mail: sua senha continua a mesma.</p>',
      });
    } catch (erro) {
      console.error('Erro ao enviar o link de redefinição de senha', erro);
    }
  };
}

function escaparHtml(texto: string): string {
  return texto.replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]!);
}

/**
 * Troca a senha a partir do link do e-mail. O link vale uma vez; todas as sessões abertas da conta
 * caem e uma nova é criada nesta requisição (o usuário já sai logado).
 */
export async function redefinirSenha(token: unknown, senha: unknown): Promise<Usuario> {
  if (typeof token !== 'string' || !token) throw new ErroValidacao('Link inválido ou expirado.');
  const tokenHash = hashToken(token);
  // Consulta o dono sem gastar o link: um erro na senha nova não deve invalidá-lo.
  const dono = await usuarioDoTokenRedefinicao(tokenHash);
  if (!dono) throw new ErroValidacao('Link inválido ou expirado.');
  const novoHash = await hashSenha(senha, dono);
  // Consumo atômico: se outro pedido usou o link nesse meio-tempo, este falha.
  if ((await consumirTokenRedefinicao(tokenHash)) !== dono.id) throw new ErroValidacao('Link inválido ou expirado.');

  await atualizarSenha(dono.id, novoHash);
  await apagarSessoesDoUsuario(dono.id);
  await limparTentativas('login', dono.email);
  await criarSessao(dono.id);
  return dono;
}

/** Troca a senha de quem está logado; as outras sessões da conta caem, a atual continua. */
export async function trocarSenha(senhaAtual: unknown, novaSenha: unknown): Promise<void> {
  const usuario = await exigirUsuario();
  const hashAtual = await buscarSenhaHash(usuario.id);
  const confere = hashAtual !== null && (await bcrypt.compare(typeof senhaAtual === 'string' ? senhaAtual : '', hashAtual));
  // 400, não 401: o cliente (buscarApi) trata 401 como sessão expirada e manda para o login.
  if (!confere) throw new ErroValidacao('Senha atual incorreta.');
  if (senhaAtual === novaSenha) throw new ErroValidacao('A nova senha deve ser diferente da atual.');
  await atualizarSenha(usuario.id, await hashSenha(novaSenha, usuario));
  await apagarSessoesDoUsuario(usuario.id, (await tokenHashAtual()) ?? undefined);
}

/** Outras sessões abertas da conta (outros navegadores/aparelhos). */
export async function contarOutrasSessoes(): Promise<number> {
  const usuario = await exigirUsuario();
  return contarSessoes(usuario.id, (await tokenHashAtual()) ?? undefined);
}

/** Encerra as sessões da conta em outros navegadores/aparelhos; devolve quantas foram encerradas. */
export async function encerrarOutrasSessoes(): Promise<number> {
  const usuario = await exigirUsuario();
  const atual = await tokenHashAtual();
  if (!atual) throw new ErroNaoAutenticado();
  return apagarSessoesDoUsuario(usuario.id, atual);
}

export async function encerrarSessao(): Promise<void> {
  const loja = await cookies();
  const token = loja.get(COOKIE_SESSAO)?.value;
  if (token) await apagarSessao(hashToken(token));
  loja.delete(COOKIE_SESSAO);
}

/** Usuário logado na requisição atual, ou null. */
export async function usuarioAtual(): Promise<Usuario | null> {
  const loja = await cookies();
  const token = loja.get(COOKIE_SESSAO)?.value;
  if (!token) return null;
  const usuario = await usuarioDaSessao(hashToken(token));
  // Cookie de sessão expirada/inexistente: apaga, senão o proxy (que só vê o cookie) mandaria
  // /login de volta para / e o usuário ficaria em loop.
  if (!usuario) loja.delete(COOKIE_SESSAO);
  return usuario;
}

/** Usuário logado; lança ErroNaoAutenticado (→ 401 em respostaDeErro) se não houver. */
export async function exigirUsuario(): Promise<Usuario> {
  const usuario = await usuarioAtual();
  if (!usuario) throw new ErroNaoAutenticado();
  return usuario;
}

async function tokenHashAtual(): Promise<string | null> {
  const token = (await cookies()).get(COOKIE_SESSAO)?.value;
  return token ? hashToken(token) : null;
}

export type Contexto =
  | { tipo: 'pessoal' }
  | {
      tipo: 'grupo';
      grupoId: number;
      nome: string;
      souHost: boolean;
      /** Nome do(a) dono(a) (host) do grupo, para as mensagens de permissão; '' se a conta foi excluída. */
      nomeDono: string;
      privilegios: Privilegios;
      /** Ex-membro ou grupo finalizado: só consulta. */
      somenteLeitura: boolean;
      motivo: 'finalizado' | 'saiu' | null;
      /** Para ex-membro: data da saída (ISO); só as compras registradas até ela aparecem. */
      ate: string | null;
    };

/** Escopo e contexto do usuário num grupo de que participa ou participou; null se nunca participou. */
async function acessoAoGrupo(usuarioId: number, grupoId: number): Promise<{ escopo: Escopo; contexto: Contexto } | null> {
  const p = await buscarParticipacao(usuarioId, grupoId);
  if (!p) return null;
  const ate = p.membro.saiuEm;
  const motivo = p.grupo.finalizadoEm ? 'finalizado' : ate ? 'saiu' : null;
  const somenteLeitura = motivo !== null;
  const privilegios = privilegiosEfetivos(p);
  return {
    escopo: { tipo: 'grupo', usuarioId, grupoId, privilegios, somenteLeitura, ate, nomeDono: p.nomeDono },
    contexto: {
      tipo: 'grupo',
      grupoId,
      nome: p.grupo.nome,
      souHost: p.souHost,
      nomeDono: p.nomeDono,
      privilegios,
      somenteLeitura,
      motivo,
      ate: ate ? ate.toISOString() : null,
    },
  };
}

/**
 * Escopo dos dados da requisição: a conta pessoal do usuário logado ou o grupo escolhido na
 * sessão. Todas as rotas de dados (transações, categorias, fontes, IA) passam por aqui; as
 * permissões do grupo são aplicadas no repositório a partir do escopo. Ex-membros e grupos
 * finalizados abrem em modo somente leitura. Se o usuário nunca participou do grupo guardado
 * na sessão, ela volta para a conta pessoal.
 */
export async function exigirEscopo(): Promise<{ usuario: Usuario; escopo: Escopo; contexto: Contexto }> {
  const usuario = await exigirUsuario();
  const tokenHash = await tokenHashAtual();
  const grupoId = tokenHash ? await grupoAtivoDaSessao(tokenHash) : null;
  if (grupoId !== null) {
    const acesso = await acessoAoGrupo(usuario.id, grupoId);
    if (acesso) return { usuario, ...acesso };
    if (tokenHash) await definirGrupoAtivoDaSessao(tokenHash, null);
  }
  return { usuario, escopo: escopoPessoal(usuario.id), contexto: { tipo: 'pessoal' } };
}

/**
 * Contexto atual e os grupos para onde o usuário pode alternar (os encerrados marcados como
 * histórico). Também leva os pedidos de permissão (#134): `meusPedidos` = os pendentes do usuário
 * no grupo atual; `pedidosParaResponder` = quantos esperam por ele como dono(a) (menu da conta).
 */
export async function contextoEOpcoes() {
  const { usuario, contexto } = await exigirEscopo();
  const ativoNoGrupo = contexto.tipo === 'grupo' && !contexto.somenteLeitura && !contexto.souHost;
  const [lista, meusPedidos, pedidosParaResponder] = await Promise.all([
    listarGruposDoUsuario(usuario.id),
    ativoNoGrupo ? meusPedidosPendentes(usuario.id, contexto.grupoId) : Promise.resolve([]),
    contarPedidosParaDono(usuario.id),
  ]);
  const grupos = lista.map((g) => ({
    grupoId: g.id,
    nome: g.nome,
    historico: g.saiu || g.finalizado,
  }));
  return { contexto, grupos, meusPedidos, pedidosParaResponder };
}

/** Troca o contexto da sessão (null = conta pessoal). Grupo de que nunca participou → ErroValidacao. */
export async function definirContexto(grupoId: unknown): Promise<void> {
  const usuario = await exigirUsuario();
  const tokenHash = await tokenHashAtual();
  if (!tokenHash) throw new ErroNaoAutenticado();
  if (grupoId === null) return definirGrupoAtivoDaSessao(tokenHash, null);
  if (typeof grupoId !== 'number' || !Number.isInteger(grupoId)) throw new ErroValidacao('Grupo inválido.');
  if (!(await acessoAoGrupo(usuario.id, grupoId))) throw new ErroValidacao('Você não participa deste grupo.');
  await definirGrupoAtivoDaSessao(tokenHash, grupoId);
}
