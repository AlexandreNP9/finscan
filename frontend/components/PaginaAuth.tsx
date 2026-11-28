import type { ReactNode } from 'react';

// Moldura e classes compartilhadas pelas telas de acesso (login, cadastro, recuperação) e pela
// página da conta.

export const classeInput =
  'w-full min-h-11 rounded-lg border border-linha-forte bg-superficie px-3 text-[15px] outline-none focus:border-acao';
export const classeLabel = 'block text-[13px] font-medium text-texto-2 mb-1.5';

/** Tela centralizada, sem a navegação do app, para quem ainda não entrou. */
export default function PaginaAuth({ titulo, subtitulo, children }: { titulo: string; subtitulo: ReactNode; children: ReactNode }) {
  return (
    <main className="flex-1 flex items-start md:items-center justify-center px-4 py-12">
      <div className="w-full max-w-sm">
        <p className="text-[17px] font-semibold tracking-tight">FinScan</p>
        <h1 className="mt-8 text-[24px] font-semibold tracking-tight">{titulo}</h1>
        <p className="mt-1 text-texto-2">{subtitulo}</p>
        {children}
      </div>
    </main>
  );
}
