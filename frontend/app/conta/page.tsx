"use client";

import { useEffect, useState, type FormEvent, type ReactNode } from 'react';
import { buscarApi } from '../../lib/cliente';
import { avaliarSenha } from '../../lib/senha';
import Estrutura from '../../components/Estrutura';
import Aviso from '../../components/Aviso';
import Botao, { Spinner } from '../../components/Botao';
import MedidorSenha from '../../components/MedidorSenha';
import { classeInput, classeLabel } from '../../components/PaginaAuth';
import { EVENTO_NOME_ALTERADO } from '../../components/MenuUsuario';

type Mensagem = { tipo: 'sucesso' | 'erro'; texto: string } | null;
type Usuario = { id: number; nome: string; email: string };

/** POST/PUT com JSON; devolve os dados da resposta ou a mensagem de erro. */
async function enviar(url: string, method: string, corpo?: unknown): Promise<{ ok: true; dados: Record<string, unknown> } | { ok: false; erro: string }> {
  try {
    const res = await buscarApi(url, {
      method,
      headers: corpo === undefined ? undefined : { 'Content-Type': 'application/json' },
      body: corpo === undefined ? undefined : JSON.stringify(corpo),
    });
    const d = await res.json().catch(() => null);
    return res.ok && d?.sucesso ? { ok: true, dados: d } : { ok: false, erro: d?.erro || 'Não foi possível concluir.' };
  } catch {
    return { ok: false, erro: 'Erro de conexão.' };
  }
}

export default function Conta() {
  const [usuario, setUsuario] = useState<Usuario | null>(null);
  const [outrasSessoes, setOutrasSessoes] = useState(0);
  const [erroCarregar, setErroCarregar] = useState('');

  useEffect(() => {
    buscarApi('/api/conta')
      .then((res) => res.json())
      .then((d) => {
        if (!d.sucesso) return setErroCarregar(d.erro || 'Não foi possível carregar a conta.');
        setUsuario(d.usuario);
        setOutrasSessoes(d.outrasSessoes);
      })
      .catch(() => setErroCarregar('Erro de conexão.'));
  }, []);

  return (
    <Estrutura>
      <div className="max-w-xl">
        <h1 className="text-[24px] font-semibold tracking-tight">Minha conta</h1>
        <p className="mt-1 text-texto-2">Seus dados de acesso e os aparelhos conectados.</p>

        {erroCarregar ? (
          <Aviso tipo="erro" className="mt-6">{erroCarregar}</Aviso>
        ) : !usuario ? (
          <p className="mt-6 text-texto-3">Carregando…</p>
        ) : (
          <>
            <DadosConta usuario={usuario} aoSalvar={setUsuario} />
            <TrocarSenha usuario={usuario} aoTrocar={() => setOutrasSessoes(0)} />
            <Sessoes outras={outrasSessoes} aoEncerrar={() => setOutrasSessoes(0)} />
          </>
        )}
      </div>
    </Estrutura>
  );
}

function Secao({ id, titulo, descricao, children }: { id: string; titulo: string; descricao?: ReactNode; children: ReactNode }) {
  return (
    <section aria-labelledby={id} className="mt-10 border-t border-linha pt-6">
      <h2 id={id} className="text-[17px] font-semibold">{titulo}</h2>
      {descricao && <p className="mt-1 text-[14px] text-texto-2">{descricao}</p>}
      {children}
    </section>
  );
}

function DadosConta({ usuario, aoSalvar }: { usuario: Usuario; aoSalvar: (u: Usuario) => void }) {
  const [nome, setNome] = useState(usuario.nome);
  const [mensagem, setMensagem] = useState<Mensagem>(null);
  const [salvando, setSalvando] = useState(false);
  const alterado = nome.trim() !== usuario.nome;

  const salvar = async (e: FormEvent) => {
    e.preventDefault();
    setMensagem(null);
    setSalvando(true);
    const r = await enviar('/api/conta', 'PUT', { nome });
    setSalvando(false);
    if (!r.ok) return setMensagem({ tipo: 'erro', texto: r.erro });
    const atualizado = r.dados.usuario as Usuario;
    aoSalvar(atualizado);
    setNome(atualizado.nome);
    window.dispatchEvent(new CustomEvent(EVENTO_NOME_ALTERADO, { detail: atualizado.nome }));
    setMensagem({ tipo: 'sucesso', texto: 'Nome atualizado.' });
  };

  return (
    <Secao id="titulo-dados" titulo="Dados">
      <form onSubmit={salvar} className="mt-4 space-y-4">
        <div>
          <label htmlFor="nome" className={classeLabel}>Nome</label>
          <input id="nome" type="text" autoComplete="name" required maxLength={100}
            value={nome} onChange={(e) => setNome(e.target.value)} className={classeInput} />
        </div>
        <div>
          <p className={classeLabel}>E-mail</p>
          <p className="text-[15px]">{usuario.email}</p>
        </div>
        {mensagem && <Aviso tipo={mensagem.tipo}>{mensagem.texto}</Aviso>}
        <Botao type="submit" disabled={salvando || !alterado}>
          {salvando ? <><Spinner /> Salvando…</> : 'Salvar nome'}
        </Botao>
      </form>
    </Secao>
  );
}

function TrocarSenha({ usuario, aoTrocar }: { usuario: Usuario; aoTrocar: () => void }) {
  const [atual, setAtual] = useState('');
  const [nova, setNova] = useState('');
  const [confirmacao, setConfirmacao] = useState('');
  const [mensagem, setMensagem] = useState<Mensagem>(null);
  const [salvando, setSalvando] = useState(false);

  const salvar = async (e: FormEvent) => {
    e.preventDefault();
    setMensagem(null);
    const { nivel, dicas } = avaliarSenha(nova, usuario);
    if (nivel === 0) return setMensagem({ tipo: 'erro', texto: dicas[0] ?? 'Senha muito fraca.' });
    if (nova !== confirmacao) return setMensagem({ tipo: 'erro', texto: 'As senhas novas não conferem.' });
    setSalvando(true);
    const r = await enviar('/api/conta/senha', 'POST', { senhaAtual: atual, novaSenha: nova });
    setSalvando(false);
    if (!r.ok) return setMensagem({ tipo: 'erro', texto: r.erro });
    setAtual('');
    setNova('');
    setConfirmacao('');
    aoTrocar();
    setMensagem({ tipo: 'sucesso', texto: 'Senha alterada. As sessões em outros aparelhos foram encerradas.' });
  };

  return (
    <Secao id="titulo-senha" titulo="Senha" descricao="Ao trocar a senha, as sessões abertas em outros aparelhos são encerradas.">
      <form onSubmit={salvar} className="mt-4 space-y-4">
        {/* Ajuda gerenciadores de senha a saber de qual conta é a senha nova. */}
        <input type="email" autoComplete="username" value={usuario.email} readOnly hidden />
        <div>
          <label htmlFor="senha-atual" className={classeLabel}>Senha atual</label>
          <input id="senha-atual" type="password" autoComplete="current-password" required maxLength={72}
            value={atual} onChange={(e) => setAtual(e.target.value)} className={classeInput} />
        </div>
        <div>
          <label htmlFor="senha-nova" className={classeLabel}>Senha nova</label>
          <input id="senha-nova" type="password" autoComplete="new-password" required minLength={8} maxLength={72}
            aria-describedby="forca-senha"
            value={nova} onChange={(e) => setNova(e.target.value)} className={classeInput} />
          <MedidorSenha id="forca-senha" senha={nova} nome={usuario.nome} email={usuario.email} />
        </div>
        <div>
          <label htmlFor="senha-confirmacao" className={classeLabel}>Repita a senha nova</label>
          <input id="senha-confirmacao" type="password" autoComplete="new-password" required maxLength={72}
            value={confirmacao} onChange={(e) => setConfirmacao(e.target.value)} className={classeInput} />
        </div>
        {mensagem && <Aviso tipo={mensagem.tipo}>{mensagem.texto}</Aviso>}
        <Botao type="submit" disabled={salvando}>
          {salvando ? <><Spinner /> Salvando…</> : 'Trocar senha'}
        </Botao>
      </form>
    </Secao>
  );
}

function Sessoes({ outras, aoEncerrar }: { outras: number; aoEncerrar: () => void }) {
  const [mensagem, setMensagem] = useState<Mensagem>(null);
  const [encerrando, setEncerrando] = useState(false);

  const encerrar = async () => {
    setMensagem(null);
    setEncerrando(true);
    const r = await enviar('/api/conta/sessoes', 'POST');
    setEncerrando(false);
    if (!r.ok) return setMensagem({ tipo: 'erro', texto: r.erro });
    const n = r.dados.encerradas as number;
    aoEncerrar();
    setMensagem({ tipo: 'sucesso', texto: n === 1 ? '1 sessão encerrada.' : `${n} sessões encerradas.` });
  };

  return (
    <Secao
      id="titulo-sessoes"
      titulo="Aparelhos conectados"
      descricao={
        outras === 0
          ? 'Sua conta só está aberta neste navegador.'
          : `Além deste navegador, sua conta está aberta em ${outras === 1 ? 'mais 1 sessão' : `mais ${outras} sessões`}.`
      }
    >
      {mensagem && <Aviso tipo={mensagem.tipo} className="mt-4">{mensagem.texto}</Aviso>}
      <Botao variante="secundario" onClick={encerrar} disabled={encerrando || outras === 0} className="mt-4">
        {encerrando ? <><Spinner /> Encerrando…</> : 'Sair de todos os outros aparelhos'}
      </Botao>
    </Secao>
  );
}
