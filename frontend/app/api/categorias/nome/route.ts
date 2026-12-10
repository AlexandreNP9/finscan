import { categorias } from '../../../../lib/db/schema';
import { rotaRenomear } from '../../../../lib/rota-renomear';

/** Renomeia uma categoria de gasto sem tirar a categoria dos itens dela. */
export const PUT = rotaRenomear(categorias, 'Erro ao renomear a categoria');
