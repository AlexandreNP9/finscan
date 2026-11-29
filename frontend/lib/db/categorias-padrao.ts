// Categorias criadas para cada conta nova (em `criarUsuario`) e cada grupo novo (em `criarGrupo`),
// para já ser possível categorizar.
// A lista pode ser editada depois em /categorias.
export const CATEGORIAS_PADRAO = [
  'Mercearia Básica',
  'Hortifruti',
  'Açougue e Peixaria',
  'Frios e Laticínios',
  'Padaria e Confeitaria',
  'Congelados',
  'Lanches e Doces',
  'Bebidas Não Alcoólicas',
  'Bebidas Alcoólicas',
  'Higiene Pessoal',
  'Cuidados Pessoais e Beleza',
  'Limpeza da Casa',
  'Bebês e Crianças',
  'Pet Shop',
  'Utilidades Domésticas',
  'Bazar e Manutenção',
  'Farmácia e Saúde',
  'Papelaria',
  'Automotivo',
  'Vestuário',
  // Gastos sem nota fiscal, comuns no preenchimento manual.
  'Moradia',
  'Contas da casa',
  'Doações',
  'Outros',
];

// Categorias de entrada de cada conta e grupo novos (as contas e grupos que já existiam as
// receberam na migração 0008_entradas, que repete esta lista). Editáveis em /categorias.
export const CATEGORIAS_ENTRADA_PADRAO = [
  'Salário',
  'Freelance e serviços',
  'Vendas',
  'Reembolsos',
  'Rendimentos',
  'Presentes e doações',
  'Outros',
];
