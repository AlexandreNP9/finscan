import Link from 'next/link';

/** Alterna entre as categorias de gasto (/categorias) e as de entrada (/categorias/entradas). */
export default function AbasCategorias({ atual }: { atual: 'gastos' | 'entradas' }) {
  const abas = [
    { chave: 'gastos', href: '/categorias', rotulo: 'Gastos' },
    { chave: 'entradas', href: '/categorias/entradas', rotulo: 'Entradas' },
  ] as const;
  return (
    <nav aria-label="Tipo de categoria" className="mb-5 inline-flex rounded-lg bg-black/5 p-1">
      {abas.map((a) => (
        <Link
          key={a.chave}
          href={a.href}
          aria-current={atual === a.chave ? 'page' : undefined}
          className={`inline-flex items-center min-h-9 px-4 rounded-md text-[14px] ${
            atual === a.chave ? 'bg-superficie font-semibold text-texto shadow-sm' : 'text-texto-2 hover:text-texto'
          }`}
        >
          {a.rotulo}
        </Link>
      ))}
    </nav>
  );
}
