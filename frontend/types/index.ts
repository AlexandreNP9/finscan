export interface Item {
  id: number
  codigo: string
  descricao: string
  qtd: string
  un: string
  vlUnit: string
  /** Valor bruto do item, como na nota. Nas análises use `valorLiquido()` (lib/desconto.ts). */
  vlTotal: string
  /** Parte do desconto da nota que cabe ao item ('0,00' = nenhum). */
  desconto: string
  categoria: string
  /**
   * Item sintético com o que a nota cobrou além dos itens (taxa de serviço, frete…; #153). Entra
   * nas análises por categoria, mas não nas de produto; não recebe desconto.
   */
  acrescimo?: boolean
}

export interface Transacao {
  id: number
  /**
   * 'saida' = compra/gasto (com itens); 'entrada' = dinheiro recebido (sem itens);
   * 'transferencia' = dinheiro movido de `agenteOrigem` para `agenteDestino` (sem itens, fora das análises).
   */
  tipo: 'saida' | 'entrada' | 'transferencia'
  /** Só em entradas: nome da categoria de entrada ('' = sem categoria). */
  categoriaEntrada: string
  chaveAcesso: string
  /** Valor pago (já com desconto). */
  valorTotal: string
  /** Desconto da compra: na saída com itens, a soma dos descontos dos itens. */
  desconto: string
  /** Na saída, o estabelecimento; na entrada, a descrição (ex.: "Salário da empresa X"). */
  estabelecimento: string
  dataEmissao: string
  horaEmissao: string
  /** Mês a que a compra se refere ("AAAA-MM"); '' = mês da emissão. Use `mesDaTransacao()`. */
  mesReferencia: string
  agenteOrigem: string
  /** Só em transferências: a conta que recebeu ('' se removida). */
  agenteDestino: string
  /** Nome de quem registrou a transação ('' se ainda não atribuída). */
  usuario: string
  items: Item[]
}

/** Resposta de /api/categorizar para um item. */
export interface SugestaoItem {
  id: number
  descricaoLimpa: string
  /** Sempre uma categoria já cadastrada ('' se a IA devolveu algo fora da lista). */
  categoria: string
  /** Categoria que ainda não existe e se encaixaria melhor (opcional). */
  novaCategoria?: string
  motivo?: string
}

/** Item já categorizado que a IA propõe mover para uma categoria nova. */
export interface CandidatoRemapeamento {
  id: number
  descricao: string
  categoria: string
}

/** Saldo atual de uma conta (fonte pagadora), de GET /api/agentes/saldos. */
export interface SaldoConta {
  nome: string
  /** Formato BR, pode ser negativo ("-120,50"). */
  saldo: string
  /** false = nenhum saldo informado: o valor é só a soma das movimentações registradas. */
  saldoInformado: boolean
  /** Dia do saldo informado ("AAAA-MM-DD"), '' se não houver. */
  referencia: string
}
