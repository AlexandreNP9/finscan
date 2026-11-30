/** "Outros" é o resto: fica sempre no fim da lista, fora da ordem alfabética. */
const ULTIMA = 'outros';

const comparador = new Intl.Collator('pt-BR', { sensitivity: 'base', numeric: true });

/** Mesmo nome ignorando maiúsculas e acentos ("açougue" = "Acougue"). */
export const mesmoNome = (a: string, b: string) => comparador.compare(a.trim(), b.trim()) === 0;

/** Categorias em ordem alfabética (pt-BR, sem diferenciar acento/maiúscula), com "Outros" por último. */
export function ordenarCategorias(nomes: string[]): string[] {
  const ehUltima = (n: string) => mesmoNome(n, ULTIMA);
  return [...nomes].sort((a, b) => Number(ehUltima(a)) - Number(ehUltima(b)) || comparador.compare(a, b));
}
