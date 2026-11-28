"use client";

import { avaliarSenha } from '../lib/senha';

const CORES = ['bg-erro', 'bg-erro', 'bg-alerta', 'bg-sucesso', 'bg-sucesso'];
const TEXTOS = ['text-erro', 'text-erro', 'text-alerta', 'text-sucesso', 'text-sucesso'];

/**
 * Força da senha enquanto o usuário digita: 4 segmentos, o rótulo e a dica principal. A mesma
 * avaliação roda no servidor, que recusa as "muito fracas". `id` liga o medidor ao campo
 * (aria-describedby).
 */
export default function MedidorSenha({ id, senha, nome, email }: { id: string; senha: string; nome?: string; email?: string }) {
  if (!senha) {
    return <p id={id} className="text-[13px] text-texto-3 mt-1.5">Mínimo de 8 caracteres. Uma frase curta é fácil de lembrar e difícil de adivinhar.</p>;
  }
  const { nivel, rotulo, dicas } = avaliarSenha(senha, { nome, email });
  return (
    <div id={id} className="mt-2">
      <div className="flex gap-1" aria-hidden>
        {[1, 2, 3, 4].map((n) => (
          <span key={n} className={`h-1.5 flex-1 rounded-full ${n <= Math.max(nivel, 1) ? CORES[nivel] : 'bg-linha'}`} />
        ))}
      </div>
      <p className="mt-1.5 text-[13px] leading-snug" aria-live="polite">
        <span className={`font-semibold ${TEXTOS[nivel]}`}>{rotulo}</span>
        {dicas[0] && <span className="text-texto-3">. {dicas[0]}</span>}
      </p>
    </div>
  );
}
