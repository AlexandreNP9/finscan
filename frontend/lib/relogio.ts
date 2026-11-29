import { useSyncExternalStore } from 'react';

// Data e hora locais para preencher formulários. Lidas só no navegador: com cacheComponents, a
// página é pré-renderizada no build, e um `new Date()` no estado inicial ficaria congelado ali.

const semAssinatura = () => () => {};

/** Hoje em AAAA-MM-DD, no fuso local (toISOString usaria UTC e poderia virar o dia). */
export const hojeLocal = () => new Date().toLocaleDateString('sv-SE');

/** Agora em HH:MM, no fuso local. */
export const horaLocal = () => new Date().toTimeString().slice(0, 5);

/** Data de hoje ('' durante o pré-render). */
export function useHoje(): string {
  return useSyncExternalStore(semAssinatura, hojeLocal, () => '');
}

/** Hora atual ('' durante o pré-render). */
export function useAgora(): string {
  return useSyncExternalStore(semAssinatura, horaLocal, () => '');
}
