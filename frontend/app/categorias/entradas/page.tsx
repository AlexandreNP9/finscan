import PaginaLista from '../../../components/PaginaLista';
import AbasCategorias from '../../../components/AbasCategorias';

export default function GerenciarCategoriasEntrada() {
  return (
    <PaginaLista
      chave="categorias-entrada"
      topo={<AbasCategorias atual="entradas" />}
      titulo="Categorias de entrada"
      descricao="Organizam o dinheiro que você recebe: salário, freelas, reembolsos… Remover uma categoria deixa as entradas dela sem categoria."
      rotulo="Nova categoria de entrada"
      placeholder="Ex.: Aluguel recebido"
      vazio="Nenhuma categoria de entrada cadastrada."
      avisoRenomear="As entradas dessa categoria continuam nela."
    />
  );
}
