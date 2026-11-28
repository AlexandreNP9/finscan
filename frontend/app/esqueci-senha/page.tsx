"use client";

import { Suspense, useState, type FormEvent } from 'react';
import Link from 'next/link';
import { useSearchParams } from 'next/navigation';
import Aviso from '../../components/Aviso';
import Botao, { Spinner } from '../../components/Botao';
import PaginaAuth, { classeInput, classeLabel } from '../../components/PaginaAuth';

const SUBTITULO = 'Informe o e-mail da conta. Vamos enviar um link para você escolher uma senha nova.';

// useSearchParams exige um limite de Suspense para a rota continuar pré-renderizada.
export default function EsqueciSenha() {
  return (
    <Suspense fallback={<PaginaAuth titulo="Esqueci minha senha" subtitulo={SUBTITULO}>{null}</PaginaAuth>}>
      <Formulario />
    </Suspense>
  );
}

function Formulario() {
  // O link do login já traz o e-mail digitado lá.
  const [email, setEmail] = useState(useSearchParams().get('email') ?? '');
  const [enviado, setEnviado] = useState(false);
  const [erro, setErro] = useState('');
  const [enviando, setEnviando] = useState(false);

  const enviar = async (e: FormEvent) => {
    e.preventDefault();
    setErro('');
    setEnviando(true);
    try {
      const res = await fetch('/api/auth/esqueci-senha', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email }),
      });
      const data = await res.json();
      if (data.sucesso) setEnviado(true);
      else setErro(data.erro || 'Não foi possível continuar.');
    } catch {
      setErro('Erro de conexão.');
    } finally {
      setEnviando(false);
    }
  };

  return (
    <PaginaAuth titulo="Esqueci minha senha" subtitulo={SUBTITULO}>
      {enviado ? (
        <div className="mt-6 space-y-4">
          <Aviso tipo="sucesso">
            Se houver uma conta com <strong className="font-semibold">{email.trim()}</strong>, enviamos um link para
            redefinir a senha. Ele vale por 1 hora e só pode ser usado uma vez.
          </Aviso>
          <p className="text-[14px] text-texto-2">
            Não chegou? Confira a caixa de spam ou{' '}
            <button type="button" onClick={() => setEnviado(false)} className="font-semibold text-acao hover:underline underline-offset-2">
              tente de novo
            </button>
            .
          </p>
        </div>
      ) : (
        <form onSubmit={enviar} className="mt-6 space-y-4">
          <div>
            <label htmlFor="email" className={classeLabel}>E-mail</label>
            <input id="email" type="email" autoComplete="email" required autoFocus
              value={email} onChange={(e) => setEmail(e.target.value)} className={classeInput} />
          </div>

          {erro && <Aviso tipo="erro">{erro}</Aviso>}

          <Botao type="submit" disabled={enviando} className="w-full min-h-12">
            {enviando ? <><Spinner /> Enviando…</> : 'Enviar link'}
          </Botao>
        </form>
      )}

      <p className="mt-6 text-[15px] text-texto-2">
        Lembrou?{' '}
        <Link href="/login" className="font-semibold text-acao hover:underline underline-offset-2">Voltar para o login</Link>
      </p>
    </PaginaAuth>
  );
}
