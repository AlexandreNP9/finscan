// Helpers usados pelas páginas (client components).

import { ehPermissao, type Permissao } from './permissoes';

/**
 * Mensagens de 403 por falta de privilégio de grupo já recebidas nesta página → a permissão que
 * faltou. Assim um `<Aviso tipo="erro">` com essa mensagem sabe oferecer "Pedir permissão" (#134)
 * sem que cada página precise guardar mais que a string do erro.
 */
const falhasDePermissao = new Map<string, Permissao>();

export const permissaoDaMensagem = (mensagem: string): Permissao | undefined => falhasDePermissao.get(mensagem);

/**
 * `fetch` para as rotas /api. Se a sessão tiver expirado (401), manda para o login, voltando
 * depois para a página atual. Um 403 com `permissao` fica registrado (ver `permissaoDaMensagem`).
 */
export async function buscarApi(url: string, init?: RequestInit): Promise<Response> {
  const res = await fetch(url, init);
  if (res.status === 403) {
    const corpo = await res.clone().json().catch(() => null);
    if (typeof corpo?.erro === 'string' && ehPermissao(corpo.permissao)) falhasDePermissao.set(corpo.erro, corpo.permissao);
  }
  if (res.status === 401 && typeof window !== 'undefined') {
    const atual = window.location.pathname + window.location.search;
    window.location.replace(`/login?proximo=${encodeURIComponent(atual)}`);
    // Não resolve: a página vai ser trocada, e quem chamou não deve tratar a resposta.
    return new Promise<Response>(() => {});
  }
  return res;
}

/** Destino pós-login vindo de `?proximo=`; só aceita caminhos internos (evita open redirect). */
export function destinoPosLogin(): string {
  const proximo = new URLSearchParams(window.location.search).get('proximo');
  return proximo && proximo.startsWith('/') && !proximo.startsWith('//') && !proximo.startsWith('/\\')
    ? proximo
    : '/';
}
