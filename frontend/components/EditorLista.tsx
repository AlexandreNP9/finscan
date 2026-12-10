"use client";

import { useCallback, useEffect, useState, type FormEvent } from 'react';
import { buscarApi } from '../lib/cliente';
import Botao, { Spinner } from './Botao';
import { CloseIcon, PencilIcon, TrashIcon } from './icons';
import { PedirSeFaltouPermissao } from './PedirPermissao';
import { mesmoNome, ordenarCategorias } from '../lib/categorias';

export type ChaveLista = 'categorias' | 'categorias-entrada' | 'agentes';

/** Campo do JSON (resposta do GET e corpo do POST) de cada lista. */
const CAMPO: Record<ChaveLista, string> = { categorias: 'categorias', 'categorias-entrada': 'categoriasEntrada', agentes: 'agentes' };

/** Categorias são mostradas em ordem alfabética (como o GET devolve); contas seguem a ordem salva. */
const ALFABETICAS: ChaveLista[] = ['categorias', 'categorias-entrada'];

/**
 * Carrega e salva uma das listas do usuário (`/api/categorias`, `/api/categorias-entrada` ou
 * `/api/agentes`). O POST substitui a lista inteira, então `salvar` sempre envia todos os itens.
 */
export function useListaServidor(chave: ChaveLista) {
  const [itens, setItensEstado] = useState<string[]>([]);
  // Nomes que já existem no servidor: só esses precisam do PUT ao renomear.
  const [salvos, setSalvos] = useState<string[]>([]);
  const [carregando, setCarregando] = useState(true);
  const [erroCarregar, setErroCarregar] = useState('');
  const [sujo, setSujo] = useState(false);

  const carregar = useCallback(() => {
    return buscarApi(`/api/${chave}`)
      .then((res) => res.json())
      .then((data) => {
        if (data.sucesso) {
          setItensEstado(data[CAMPO[chave]]);
          setSalvos(data[CAMPO[chave]]);
          setErroCarregar('');
        } else {
          setErroCarregar(data.erro || 'Não foi possível carregar a lista.');
        }
      })
      .catch(() => setErroCarregar('Erro de conexão.'))
      .finally(() => setCarregando(false));
  }, [chave]);

  useEffect(() => {
    carregar();
  }, [carregar]);

  const setItens = (novos: string[]) => {
    setItensEstado(novos);
    setSujo(true);
  };

  /** Devolve '' em caso de sucesso ou a mensagem de erro. */
  const salvar = async (lista: string[] = itens): Promise<string> => {
    try {
      const res = await buscarApi(`/api/${chave}`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ [CAMPO[chave]]: lista }),
      });
      const data = await res.json().catch(() => null);
      if (!res.ok || !data?.sucesso) return data?.erro || 'Não foi possível salvar.';
      setItensEstado(lista);
      setSalvos(lista);
      setSujo(false);
      return '';
    } catch {
      return 'Erro de conexão.';
    }
  };

  /**
   * Renomeia na hora, fora do "Salvar alterações": um item que já está no servidor vai pelo PUT
   * (mantém o registro e o que aponta para ele); um incluído e ainda não salvo muda só aqui.
   * As outras alterações pendentes continuam pendentes. Devolve '' em caso de sucesso ou o erro.
   * Todas as listas têm a rota `PUT /api/<chave>/nome` (#140, #148).
   */
  const renomear = async (antigo: string, novo: string): Promise<string> => {
    const trocar = (lista: string[], nome: string) => {
      const trocada = lista.map((i) => (i === antigo ? nome : i));
      return ALFABETICAS.includes(chave) ? ordenarCategorias(trocada) : trocada;
    };
    if (!salvos.includes(antigo)) {
      setItensEstado((atuais) => trocar(atuais, novo));
      return '';
    }
    try {
      const res = await buscarApi(`/api/${chave}/nome`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ nomeAtual: antigo, nomeNovo: novo }),
      });
      const data = await res.json().catch(() => null);
      if (!res.ok || !data?.sucesso) return data?.erro || 'Não foi possível renomear.';
      setItensEstado((atuais) => trocar(atuais, data.nome));
      setSalvos((atuais) => trocar(atuais, data.nome));
      return '';
    } catch {
      return 'Erro de conexão.';
    }
  };

  return {
    itens,
    setItens,
    carregando,
    erroCarregar,
    sujo,
    salvar,
    recarregar: carregar,
    renomear,
  };
}

type Props = {
  itens: string[];
  onChange: (itens: string[]) => void;
  /** Rótulo do campo de inclusão, ex.: "Nova categoria". */
  rotulo: string;
  placeholder?: string;
  /** Sugestões de um toque; as que já estão na lista ficam ocultas. */
  sugestoes?: string[];
  vazio?: string;
  /** Com esta função, cada item ganha "Renomear" (com confirmação). Devolve '' ou a mensagem de erro. */
  aoRenomear?: (antigo: string, novo: string) => Promise<string>;
  /** Frase extra da confirmação de renomear, ex.: o que continua ligado ao item. */
  avisoRenomear?: string;
};

type Renomeando = { item: string; nome: string; confirmando: boolean; salvando: boolean; erro: string };

/** Campo para incluir + lista com remoção (confirmação na própria linha). Não salva sozinho. */
export default function EditorLista({
  itens,
  onChange,
  rotulo,
  placeholder,
  sugestoes = [],
  vazio = 'Nada cadastrado ainda.',
  aoRenomear,
  avisoRenomear,
}: Props) {
  const [novo, setNovo] = useState('');
  const [erro, setErro] = useState('');
  const [confirmando, setConfirmando] = useState<string | null>(null);
  const [renomeando, setRenomeando] = useState<Renomeando | null>(null);

  const alterarRenomeio = (mudancas: Partial<Renomeando>) => setRenomeando((r) => r && { ...r, ...mudancas });

  /** Valida o nome novo e passa para a confirmação. */
  const pedirConfirmacao = (e: FormEvent) => {
    e.preventDefault();
    if (!renomeando) return;
    const nome = renomeando.nome.trim();
    if (!nome) return alterarRenomeio({ erro: 'Informe o nome.' });
    if (nome === renomeando.item) return setRenomeando(null);
    const outro = itens.find((i) => i !== renomeando.item && mesmoNome(i, nome));
    if (outro) return alterarRenomeio({ erro: `"${outro}" já está na lista.` });
    alterarRenomeio({ nome, confirmando: true, erro: '' });
  };

  const confirmarRenomeio = async () => {
    if (!renomeando || !aoRenomear) return;
    alterarRenomeio({ salvando: true, erro: '' });
    const falha = await aoRenomear(renomeando.item, renomeando.nome);
    if (falha) alterarRenomeio({ salvando: false, confirmando: false, erro: falha });
    else setRenomeando(null);
  };

  const existe = (nome: string) => itens.some((i) => mesmoNome(i, nome));

  const incluir = (nome: string) => {
    const limpo = nome.trim();
    if (!limpo) return;
    if (existe(limpo)) {
      setErro(`"${limpo}" já está na lista.`);
      return;
    }
    onChange([...itens, limpo]);
    setNovo('');
    setErro('');
  };

  const enviar = (e: FormEvent) => {
    e.preventDefault();
    incluir(novo);
  };

  const sugestoesVisiveis = sugestoes.filter((s) => !existe(s));

  return (
    <div>
      <form onSubmit={enviar}>
        <label htmlFor="novo-item" className="block text-[13px] font-medium text-texto-2 mb-1.5">{rotulo}</label>
        <div className="flex gap-2">
          <input
            id="novo-item"
            type="text"
            value={novo}
            maxLength={100}
            onChange={(e) => { setNovo(e.target.value); setErro(''); }}
            placeholder={placeholder}
            className="flex-1 min-w-0 min-h-11 rounded-lg border border-linha-forte bg-superficie px-3 text-[15px] outline-none focus:border-acao"
          />
          <Botao type="submit" variante="secundario" disabled={!novo.trim()}>Adicionar</Botao>
        </div>
      </form>
      {erro && <p role="alert" className="mt-1.5 text-[13px] text-erro">{erro}</p>}

      {sugestoesVisiveis.length > 0 && (
        <div className="mt-3 flex flex-wrap gap-2">
          {sugestoesVisiveis.map((s) => (
            <button
              key={s}
              type="button"
              onClick={() => incluir(s)}
              className="min-h-9 rounded-full border border-linha-forte bg-superficie px-3 text-[14px] text-texto-2 hover:border-acao hover:text-acao transition-colors"
            >
              + {s}
            </button>
          ))}
        </div>
      )}

      <ul className="mt-5 divide-y divide-linha border-y border-linha">
        {itens.map((item) => renomeando?.item === item ? (
          <li key={item} className="py-2">
            {renomeando.confirmando ? (
              <div role="group" aria-label="Confirmar novo nome" className="rounded-lg bg-acao-suave p-3">
                <p className="text-[14px]">
                  Renomear <strong>{item}</strong> para <strong>{renomeando.nome}</strong>?{avisoRenomear && ` ${avisoRenomear}`}
                </p>
                <div className="mt-2 flex flex-wrap gap-2">
                  <Botao onClick={confirmarRenomeio} disabled={renomeando.salvando}>
                    {renomeando.salvando ? <><Spinner /> Renomeando…</> : 'Renomear'}
                  </Botao>
                  <Botao variante="secundario" onClick={() => alterarRenomeio({ confirmando: false })} disabled={renomeando.salvando}>
                    Cancelar
                  </Botao>
                </div>
              </div>
            ) : (
              <form onSubmit={pedirConfirmacao}>
                <div className="flex gap-2">
                  <input
                    type="text"
                    value={renomeando.nome}
                    maxLength={100}
                    autoFocus
                    onChange={(e) => alterarRenomeio({ nome: e.target.value, erro: '' })}
                    onKeyDown={(e) => { if (e.key === 'Escape') setRenomeando(null); }}
                    aria-label={`Novo nome para ${item}`}
                    className="flex-1 min-w-0 min-h-11 rounded-lg border border-linha-forte bg-superficie px-3 text-[15px] outline-none focus:border-acao"
                  />
                  <Botao type="submit" variante="secundario" disabled={!renomeando.nome.trim()}>Salvar</Botao>
                  <button
                    type="button"
                    onClick={() => setRenomeando(null)}
                    aria-label="Cancelar renomear"
                    className="w-11 h-11 shrink-0 flex items-center justify-center rounded-lg text-texto-3 hover:bg-black/5"
                  >
                    <CloseIcon />
                  </button>
                </div>
              </form>
            )}
            {renomeando.erro && <p role="alert" className="mt-1.5 text-[13px] text-erro">{renomeando.erro}</p>}
            <PedirSeFaltouPermissao mensagem={renomeando.erro} />
          </li>
        ) : (
          <li key={item} className="flex items-center justify-between gap-3 min-h-12 py-1">
            <span className="text-[15px] truncate">{item}</span>
            {confirmando === item ? (
              <span className="flex items-center gap-1 shrink-0 text-[14px]">
                <span className="text-texto-3 mr-1">Remover?</span>
                <button
                  type="button"
                  onClick={() => { onChange(itens.filter((i) => i !== item)); setConfirmando(null); }}
                  className="min-h-9 px-2 rounded-md font-semibold text-erro hover:bg-erro-suave"
                >
                  Sim
                </button>
                <button type="button" onClick={() => setConfirmando(null)} className="min-h-9 px-2 rounded-md text-texto-2 hover:bg-black/5">
                  Não
                </button>
              </span>
            ) : (
              <span className="flex items-center shrink-0">
                {aoRenomear && (
                  <button
                    type="button"
                    onClick={() => { setConfirmando(null); setRenomeando({ item, nome: item, confirmando: false, salvando: false, erro: '' }); }}
                    aria-label={`Renomear ${item}`}
                    className="w-10 h-10 flex items-center justify-center rounded-md text-texto-3 hover:text-acao hover:bg-black/5 transition-colors"
                  >
                    <PencilIcon />
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => { setRenomeando(null); setConfirmando(item); }}
                  aria-label={`Remover ${item}`}
                  className="w-10 h-10 flex items-center justify-center rounded-md text-texto-3 hover:text-erro hover:bg-erro-suave transition-colors"
                >
                  <TrashIcon />
                </button>
              </span>
            )}
          </li>
        ))}
        {itens.length === 0 && <li className="py-6 text-center text-[14px] text-texto-3">{vazio}</li>}
      </ul>
    </div>
  );
}
