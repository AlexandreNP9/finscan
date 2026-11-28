"use client";

import { Suspense, useState, type FormEvent } from 'react';
import Link from 'next/link';
import { useSearchParams } from 'next/navigation';
import { avaliarSenha } from '../../lib/senha';
import Aviso from '../../components/Aviso';
import Botao, { LinkBotao, Spinner } from '../../components/Botao';
import MedidorSenha from '../../components/MedidorSenha';
import PaginaAuth, { classeInput, classeLabel } from '../../components/PaginaAuth';

const TITULO = 'Escolha uma senha nova';
const SUBTITULO = 'Ao salvar, você entra na conta e as sessões abertas em outros aparelhos são encerradas.';

// useSearchParams exige um limite de Suspense para a rota continuar pré-renderizada.
export default function RedefinirSenha() {
  return (
    <Suspense fallback={<PaginaAuth titulo={TITULO} subtitulo={SUBTITULO}>{null}</PaginaAuth>}>
      <Formulario />
    </Suspense>
  );
}

function Formulario() {
  const token = useSearchParams().get('token') ?? '';
  const [senha, setSenha] = useState('');
  const [confirmacao, setConfirmacao] = useState('');
  const [erro, setErro] = useState('');
  const [linkInvalido, setLinkInvalido] = useState(!token);
  const [enviando, setEnviando] = useState(false);

  const enviar = async (e: FormEvent) => {
    e.preventDefault();
    setErro('');
    const { nivel, dicas } = avaliarSenha(senha);
    if (nivel === 0) {
      setErro(dicas[0] ?? 'Senha muito fraca.');
      return;
    }
    if (senha !== confirmacao) {
      setErro('As senhas não conferem.');
      return;
    }
    setEnviando(true);
    try {
      const res = await fetch('/api/auth/redefinir-senha', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ token, senha }),
      });
      const data = await res.json();
      if (data.sucesso) {
        // Navegação completa para o proxy já enxergar o cookie da sessão nova.
        window.location.replace('/');
        return;
      }
      if (data.erro === 'Link inválido ou expirado.') setLinkInvalido(true);
      else setErro(data.erro || 'Não foi possível continuar.');
    } catch {
      setErro('Erro de conexão.');
    }
    setEnviando(false);
  };

  if (linkInvalido) {
    return (
      <PaginaAuth titulo="Link inválido ou expirado" subtitulo="O link de redefinição vale por 1 hora e só pode ser usado uma vez.">
        <div className="mt-6 space-y-4">
          <LinkBotao href="/esqueci-senha" className="w-full min-h-12">Pedir um link novo</LinkBotao>
          <p className="text-[15px] text-texto-2">
            <Link href="/login" className="font-semibold text-acao hover:underline underline-offset-2">Voltar para o login</Link>
          </p>
        </div>
      </PaginaAuth>
    );
  }

  return (
    <PaginaAuth titulo={TITULO} subtitulo={SUBTITULO}>
      <form onSubmit={enviar} className="mt-6 space-y-4">
        <div>
          <label htmlFor="senha" className={classeLabel}>Senha nova</label>
          <input id="senha" type="password" autoComplete="new-password" required minLength={8} maxLength={72} autoFocus
            aria-describedby="forca-senha"
            value={senha} onChange={(e) => setSenha(e.target.value)} className={classeInput} />
          <MedidorSenha id="forca-senha" senha={senha} />
        </div>

        <div>
          <label htmlFor="confirmacao" className={classeLabel}>Repita a senha nova</label>
          <input id="confirmacao" type="password" autoComplete="new-password" required maxLength={72}
            value={confirmacao} onChange={(e) => setConfirmacao(e.target.value)} className={classeInput} />
        </div>

        {erro && <Aviso tipo="erro">{erro}</Aviso>}

        <Botao type="submit" disabled={enviando} className="w-full min-h-12">
          {enviando ? <><Spinner /> Salvando…</> : 'Salvar senha e entrar'}
        </Botao>
      </form>
    </PaginaAuth>
  );
}
