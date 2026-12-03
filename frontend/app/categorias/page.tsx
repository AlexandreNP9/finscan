import PaginaLista from '../../components/PaginaLista';
import ObjetivoCategorias from '../../components/ObjetivoCategorias';
import AbasCategorias from '../../components/AbasCategorias';

export default function GerenciarCategorias() {
  return (
    <PaginaLista
      chave="categorias"
      topo={<AbasCategorias atual="gastos" />}
      titulo="Categorias de gasto"
      descricao="A IA usa esta lista para classificar os itens das suas notas. Remover uma categoria deixa os itens dela sem categoria."
      rotulo="Nova categoria"
      placeholder="Ex.: Pet Shop"
      vazio="Nenhuma categoria cadastrada."
      avisoRenomear="Os itens dessa categoria continuam nela."
    >
      <ObjetivoCategorias />
    </PaginaLista>
  );
}
