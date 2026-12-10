"use client";

import { Suspense, type ComponentProps } from 'react';
import Link from 'next/link';
import { usePathname, useSearchParams } from 'next/navigation';
import { consultaDoPeriodo, periodoDaConsulta } from '../lib/periodo';

type Props = ComponentProps<typeof Link> & { href: '/' | '/analises' };

const PAGINAS_DO_PAINEL = ['/', '/analises'];

/**
 * Link para a visão geral ou as análises que, saindo de uma delas, leva junto o período da URL
 * (os dois mostram o mesmo período). De outras páginas, abre no período padrão.
 */
export default function LinkPainel(props: Props) {
  // useSearchParams exige um limite de Suspense; enquanto isso, o link sem período.
  return (
    <Suspense fallback={<Link {...props} />}>
      <LinkComPeriodo {...props} />
    </Suspense>
  );
}

function LinkComPeriodo({ href, ...props }: Props) {
  const rota = usePathname();
  const parametros = useSearchParams();
  const periodo = PAGINAS_DO_PAINEL.includes(rota) ? periodoDaConsulta(parametros) : null;
  return <Link href={periodo ? `${href}?${consultaDoPeriodo(periodo)}` : href} {...props} />;
}
