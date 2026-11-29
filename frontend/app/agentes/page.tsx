import PaginaLista from '../../components/PaginaLista';
import { SUGESTOES_AGENTES } from '../../lib/sugestoes';
import SaldosContas from '../../components/SaldosContas';

export default function GerenciarAgentes() {
  return (
    <PaginaLista
      chave="agentes"
      titulo="Fontes pagadoras"
      descricao="Contas, cartões e carteiras de onde sai o dinheiro das suas compras e onde caem as suas entradas. Informe o saldo de cada uma para acompanhar quanto há nela."
      rotulo="Nova fonte pagadora"
      placeholder="Ex.: Cartão Inter"
      sugestoes={SUGESTOES_AGENTES}
      vazio="Nenhuma fonte pagadora cadastrada."
    >
      <SaldosContas />
    </PaginaLista>
  );
}
