import { categoriasEntrada } from '../../../../lib/db/schema';
import { rotaRenomear } from '../../../../lib/rota-renomear';

/** Renomeia uma categoria de entrada sem tirar a categoria das entradas dela. */
export const PUT = rotaRenomear(categoriasEntrada, 'Erro ao renomear a categoria de entrada');
