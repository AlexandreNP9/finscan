"use client";

import { useImperativeHandle, useState, type Ref } from 'react';
import { buscarApi } from '../lib/cliente';
import { mesmoNome } from '../lib/categorias';
import Botao, { Spinner } from './Botao';
import { ChevronIcon, CloseIcon } from './icons';
import { PedirSeFaltouPermissao } from './PedirPermissao';

/** Valor da opção "+ Nova …" (nenhum nome real é igual a ele). */
const OPCAO_NOVA = '__criar_novo__';

export type ControleSeletor = { abrirNova: () => void };

type Props = {
  id: string;
  valor: string;
  aoMudar: (valor: string) => void;
  opcoes: string[];
  /** Primeira opção, de valor '' ("Definir depois", "Escolher conta…"). */
  opcaoVazia: string;
  /** Texto da última opção, ex.: "+ Nova conta…". */
  rotuloNova: string;
  /** Placeholder do campo inline, ex.: "Nome da conta". */
  placeholder: string;
  /** Rota que cria um nome (`{ nome }` → `{ sucesso, nome }`), ex.: /api/agentes/nova. */
  rota: string;
  /** Corpo extra do POST (ex.: `{ sugerir: false }`). */
  corpoExtra?: Record<string, unknown>;
  /** O nome foi criado no servidor: a página o inclui na lista (antes de `aoMudar`). */
  aoCriar: (nome: string) => void;
  /**
   * Nomes já cadastrados, para reconhecer um repetido; padrão: `opcoes`. Útil quando `opcoes` é
   * filtrada (o destino de uma transferência não lista a origem).
   */
  existentes?: string[];
  className?: string;
  invalido?: boolean;
  descritoPor?: string;
  /** Permite abrir o campo inline de fora (ex.: aviso de "nenhuma conta cadastrada"). */
  ref?: Ref<ControleSeletor>;
};

/**
 * Select com "+ Nova …" no fim (#137, #139): escolher a opção troca o select por um campo inline
 * (nome + Criar + ×) que cria o nome na lista e já o seleciona, sem perder o resto do formulário.
 * Nome repetido (ignorando acentos/maiúsculas) só seleciona o existente. `Esc` ou × cancela. Sem
 * permissão de gerenciar listas no grupo, o erro vem com o botão "Pedir permissão".
 */
export default function SeletorComCriar({
  id, valor, aoMudar, opcoes, opcaoVazia, rotuloNova, placeholder, rota, corpoExtra, aoCriar,
  existentes = opcoes, className = '', invalido, descritoPor, ref,
}: Props) {
  const [aberto, setAberto] = useState(false);
  const [nome, setNome] = useState('');
  const [erro, setErro] = useState('');
  const [criando, setCriando] = useState(false);

  const abrir = () => {
    setNome('');
    setErro('');
    setAberto(true);
  };
  useImperativeHandle(ref, () => ({ abrirNova: abrir }));

  const fechar = () => {
    if (!criando) setAberto(false);
  };

  /** Seleciona um nome já cadastrado (se esta lista puder usá-lo). */
  const usar = (existente: string) => {
    if (!opcoes.includes(existente)) {
      setErro(`“${existente}” já existe, mas não pode ser escolhida aqui.`);
      return;
    }
    aoMudar(existente);
    setAberto(false);
  };

  const criar = async () => {
    const limpo = nome.trim();
    if (!limpo || criando) return;
    const existente = existentes.find((n) => mesmoNome(n, limpo));
    if (existente) return usar(existente);

    setCriando(true);
    setErro('');
    try {
      const res = await buscarApi(rota, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ ...corpoExtra, nome: limpo }),
      });
      const d = await res.json().catch(() => null);
      if (res.ok && d?.sucesso) {
        // O servidor devolve a grafia já cadastrada se outra aba criou o mesmo nome.
        const criado = typeof d.nome === 'string' ? d.nome : limpo;
        if (!existentes.includes(criado)) aoCriar(criado);
        aoMudar(criado);
        setAberto(false);
      } else {
        setErro(d?.erro || 'Não foi possível criar.');
      }
    } catch {
      setErro('Erro de conexão.');
    }
    setCriando(false);
  };

  if (aberto) {
    return (
      <div>
        {/* Não é <form>: o seletor pode estar dentro do formulário da página. */}
        <div className="flex gap-2">
          <input
            id={id}
            type="text"
            value={nome}
            maxLength={100}
            autoFocus
            onChange={(e) => { setNome(e.target.value); setErro(''); }}
            onKeyDown={(e) => {
              if (e.key === 'Escape') { e.preventDefault(); fechar(); }
              if (e.key === 'Enter') { e.preventDefault(); criar(); }
            }}
            placeholder={placeholder}
            aria-invalid={!!erro}
            className={`flex-1 min-w-0 min-h-11 rounded-lg border bg-superficie px-3 text-[15px] outline-none focus:border-acao ${erro ? 'border-erro' : 'border-linha-forte'}`}
          />
          <Botao onClick={criar} disabled={!nome.trim() || criando} className="px-3">
            {criando ? <Spinner /> : 'Criar'}
          </Botao>
          <button
            type="button"
            onClick={fechar}
            disabled={criando}
            aria-label="Cancelar"
            className="w-11 h-11 shrink-0 flex items-center justify-center rounded-lg text-texto-3 hover:bg-black/5"
          >
            <CloseIcon />
          </button>
        </div>
        {erro && <p role="alert" className="mt-1.5 text-[13px] text-erro">{erro}</p>}
        <PedirSeFaltouPermissao mensagem={erro} />
      </div>
    );
  }

  return (
    <div className="relative">
      <select
        id={id}
        value={valor}
        onChange={(e) => (e.target.value === OPCAO_NOVA ? abrir() : aoMudar(e.target.value))}
        aria-invalid={invalido || undefined}
        aria-describedby={descritoPor}
        className={`${className} appearance-none pr-9`}
      >
        <option value="">{opcaoVazia}</option>
        {opcoes.map((o) => <option key={o} value={o}>{o}</option>)}
        <option value={OPCAO_NOVA}>{rotuloNova}</option>
      </select>
      <ChevronIcon className="absolute right-3 top-1/2 -translate-y-1/2 pointer-events-none text-texto-3" />
    </div>
  );
}
