// Permissões de grupo que um membro pode pedir ao(à) dono(a) (#134). Sem dependências: usado no
// servidor (mensagens de erro, validação dos pedidos) e no cliente (botão "Pedir permissão").
// Na interface o papel `host` se chama "dono(a) do grupo"; código, API e banco mantêm `host`.

export const PERMISSOES = ['registrar', 'editarTodas', 'gerenciarListas'] as const;
export type Permissao = (typeof PERMISSOES)[number];

export const ehPermissao = (valor: unknown): valor is Permissao => PERMISSOES.includes(valor as Permissao);

/** Coluna/chave de `Privilegios` que cada permissão libera. */
export const PRIVILEGIO_DA_PERMISSAO = {
  registrar: 'podeRegistrar',
  editarTodas: 'podeEditarTodas',
  gerenciarListas: 'podeGerenciarListas',
} as const satisfies Record<Permissao, string>;

/** Como a permissão aparece para o(a) dono(a) ao responder um pedido. */
export const ROTULO_PERMISSAO: Record<Permissao, string> = {
  registrar: 'Registrar compras',
  editarTodas: 'Editar e categorizar compras de todos',
  gerenciarListas: 'Gerenciar categorias, contas e objetivo',
};

/** "Peça a Maria, dono(a) do grupo, para liberar." (sem nome, quando o(a) dono(a) excluiu a conta). */
export function pecaAoDono(nomeDono: string): string {
  return nomeDono ? `Peça a ${nomeDono}, dono(a) do grupo, para liberar.` : 'Peça ao(à) dono(a) do grupo para liberar.';
}

const SEM_PERMISSAO: Record<Permissao, string> = {
  registrar: 'Você não tem permissão para registrar compras ou entradas neste grupo.',
  editarTodas: 'Você só pode editar as compras que você registrou neste grupo.',
  gerenciarListas: 'Você não tem permissão para alterar categorias, contas ou o objetivo deste grupo.',
};

export function mensagemSemPermissao(permissao: Permissao, nomeDono: string): string {
  return `${SEM_PERMISSAO[permissao]} ${pecaAoDono(nomeDono)}`;
}
