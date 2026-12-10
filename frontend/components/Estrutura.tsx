"use client";

import Link from 'next/link';
import { usePathname } from 'next/navigation';
import type { ComponentProps, ReactNode } from 'react';
import MenuUsuario from './MenuUsuario';
import LinkPainel from './LinkPainel';
import SeletorContexto, { alternarContexto } from './SeletorContexto';
import { podeRegistrarNo, useContexto } from '../lib/contexto-cliente';
import { formatarData } from '../lib/moeda';
import MenuRegistrar, { BotaoRegistrarCelular } from './MenuRegistrar';
import { CarteiraIcon, HomeIcon, ListIcon, TagIcon } from './icons';

type Props = {
  children: ReactNode;
  /** Número de notas com itens sem categoria, mostrado junto ao "Categorizar" quando a página já sabe. */
  pendentes?: number;
  /** Esconde a navegação inferior do mobile (telas com rodapé de ação próprio). */
  semNavInferior?: boolean;
};

// "Análises" fica só no menu do desktop: no celular a barra inferior já tem 5 itens, então ela é
// aberta pelo link da visão geral ou pelo menu do avatar.
const ANALISES = { href: '/analises', rotulo: 'Análises' };

const LINKS = [
  { href: '/', rotulo: 'Visão geral', curto: 'Início', icone: <HomeIcon /> },
  { href: '/historico', rotulo: 'Histórico', curto: 'Histórico', icone: <ListIcon /> },
  { href: '/agentes', rotulo: 'Contas', curto: 'Contas', icone: <CarteiraIcon /> },
  { href: '/categorizar', rotulo: 'Categorizar', curto: 'Categorizar', icone: <TagIcon /> },
];

/** Links para a visão geral e as análises levam o período junto (ver `LinkPainel`). */
function LinkNav({ href, ...props }: Omit<ComponentProps<typeof Link>, 'href'> & { href: string }) {
  return href === '/' || href === '/analises' ? <LinkPainel {...props} href={href} /> : <Link {...props} href={href} />;
}

function Contador({ n }: { n?: number }) {
  if (!n) return null;
  return (
    <span className="ml-1.5 inline-flex min-w-5 h-5 px-1.5 items-center justify-center rounded-full bg-alerta-suave text-alerta text-[12px] font-semibold tabular-nums">
      {n}
    </span>
  );
}

/**
 * Estrutura das páginas logadas: barra superior (desktop: navegação + menu "Registrar") e barra
 * inferior no celular (Início · Histórico · + · Contas · Categorizar; o "+" abre o mesmo menu).
 */
export default function Estrutura({ children, pendentes, semNavInferior }: Props) {
  const rota = usePathname();
  const ativo = (href: string) => (href === '/' ? rota === '/' : rota.startsWith(href));
  const dados = useContexto();
  const podeRegistrar = podeRegistrarNo(dados);
  const contexto = dados?.contexto;

  return (
    <div className="flex-1 flex flex-col">
      <header className="sticky top-0 z-30 bg-fundo border-b border-linha" style={{ paddingTop: 'env(safe-area-inset-top)' }}>
        <div className="mx-auto w-full max-w-5xl h-16 px-4 md:px-6 flex items-center gap-3 md:gap-6">
          <LinkPainel href="/" className="text-[17px] font-semibold tracking-tight">FinScan</LinkPainel>
          <SeletorContexto />

          <nav aria-label="Principal" className="hidden md:flex items-center gap-1">
            {[LINKS[0], ANALISES, ...LINKS.slice(1)].map((l) => (
              <LinkNav
                key={l.href}
                href={l.href}
                aria-current={ativo(l.href) ? 'page' : undefined}
                className={`inline-flex items-center h-10 px-3 rounded-lg text-[15px] transition-colors ${
                  ativo(l.href) ? 'text-texto font-semibold bg-black/5' : 'text-texto-2 hover:text-texto hover:bg-black/5'
                }`}
              >
                {l.rotulo}
                {l.href === '/categorizar' && <Contador n={pendentes} />}
              </LinkNav>
            ))}
          </nav>

          <div className="ml-auto flex items-center gap-3">
            {podeRegistrar && (
              <div className="hidden md:block">
                <MenuRegistrar />
              </div>
            )}
            <MenuUsuario />
          </div>
        </div>
      </header>

      <main className={`mx-auto w-full max-w-5xl flex-1 px-4 md:px-6 pt-6 md:pt-8 ${semNavInferior ? 'pb-10' : 'pb-nav'}`}>
        {contexto?.tipo === 'grupo' && contexto.somenteLeitura && (
          <div role="status" className="mb-6 flex flex-wrap items-center justify-between gap-x-4 gap-y-1 rounded-lg bg-acao-suave px-3 py-2.5 text-[14px] text-acao">
            <span>
              {contexto.motivo === 'finalizado'
                ? `O grupo “${contexto.nome}” foi finalizado. Você está vendo o histórico, só para consulta.`
                : `Você saiu do grupo “${contexto.nome}”. Aparecem só as compras registradas até ${formatarData((contexto.ate ?? '').slice(0, 10))}, só para consulta.`}
            </span>
            <button type="button" onClick={() => alternarContexto(null)} className="font-semibold underline underline-offset-2">
              Ir para a conta pessoal
            </button>
          </div>
        )}
        {children}
      </main>

      {!semNavInferior && (
        <nav
          aria-label="Principal"
          className="md:hidden fixed bottom-0 inset-x-0 z-30 bg-superficie border-t border-linha"
          style={{ paddingBottom: 'env(safe-area-inset-bottom)' }}
        >
          <div className={`grid ${podeRegistrar ? 'grid-cols-5' : 'grid-cols-4'} h-16`}>
            {LINKS.slice(0, 2).map((l) => (
              <ItemNav
                key={l.href}
                href={l.href}
                rotulo={l.curto}
                icone={l.icone}
                // /analises não tem item na barra do celular: fica marcado o "Início", de onde ela é aberta.
                ativo={ativo(l.href) || (l.href === '/' && rota.startsWith('/analises'))}
              />
            ))}
            {podeRegistrar && <BotaoRegistrarCelular />}
            {LINKS.slice(2).map((l) => (
              <ItemNav
                key={l.href}
                href={l.href}
                rotulo={l.curto}
                icone={l.icone}
                ativo={ativo(l.href)}
                contador={l.href === '/categorizar' ? pendentes : undefined}
              />
            ))}
          </div>
        </nav>
      )}
    </div>
  );
}

function ItemNav({ href, rotulo, icone, ativo, contador }: { href: string; rotulo: string; icone: ReactNode; ativo: boolean; contador?: number }) {
  return (
    <LinkNav
      href={href}
      aria-current={ativo ? 'page' : undefined}
      className={`relative flex flex-col items-center justify-center gap-0.5 text-[11px] ${ativo ? 'text-texto font-semibold' : 'text-texto-3'}`}
    >
      {icone}
      {rotulo}
      {!!contador && (
        <span className="absolute top-2 left-1/2 ml-2 min-w-4 h-4 px-1 rounded-full bg-alerta text-white text-[10px] font-semibold flex items-center justify-center tabular-nums">
          {contador}
        </span>
      )}
    </LinkNav>
  );
}
