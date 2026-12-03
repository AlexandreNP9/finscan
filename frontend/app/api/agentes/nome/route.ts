import { agentes } from '../../../../lib/db/schema';
import { rotaRenomear } from '../../../../lib/rota-renomear';

/** Renomeia uma conta sem perder transações, transferências nem saldo. */
export const PUT = rotaRenomear(agentes, 'Erro ao renomear a conta');
