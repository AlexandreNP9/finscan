"use client";

import { useEffect, useRef, useState } from 'react';
import { useRouter } from 'next/navigation';
import Link from 'next/link';

import { buscarApi } from '../../lib/cliente';
import { centavosParaBR, paraCentavos } from '../../lib/moeda';
import Estrutura from '../../components/Estrutura';
import CampoDinheiro from '../../components/CampoDinheiro';
import Aviso from '../../components/Aviso';
import Botao, { Spinner } from '../../components/Botao';
import SeletorComCriar, { type ControleSeletor } from '../../components/SeletorComCriar';
import { ordenarCategorias } from '../../lib/categorias';
import { nomeDonoNo, podeRegistrarNo, useContexto } from '../../lib/contexto-cliente';
import { pecaAoDono } from '../../lib/permissoes';
import { useAgora, useHoje } from '../../lib/relogio';

const campo = 'w-full min-h-11 rounded-lg border border-linha-forte bg-superficie px-3 text-[15px] outline-none focus:border-acao';
const rotulo = 'block text-[13px] font-medium text-texto-2 mb-1.5';


type Erros = { descricao?: string; valor?: string; data?: string };

/** Dinheiro recebido (salário, freela, reembolso…): sem itens, uma descrição, um valor e uma categoria de entrada. */
export default function NovaEntrada() {
  const router = useRouter();
  const dadosContexto = useContexto();

  const [descricao, setDescricao] = useState('');
  const [valor, setValor] = useState('');
  const dataDeHoje = useHoje();
  const agora = useAgora();
  // null = agora, até o usuário mexer no campo ('' = sem horário).
  const [horaEscolhida, setHora] = useState<string | null>(null);
  const hora = horaEscolhida ?? agora;
  // null = hoje, até o usuário escolher outra data.
  const [dataEscolhida, setData] = useState<string | null>(null);
  const data = dataEscolhida ?? dataDeHoje;
  // null = acompanha o mês da data, até o usuário escolher outro.
  const [mesReferencia, setMesReferencia] = useState<string | null>(null);
  const [categoria, setCategoria] = useState('');
  // null = o usuário ainda não mexeu no campo; '' = escolheu "definir depois".
  const [agente, setAgente] = useState<string | null>(null);

  const [listaCategorias, setListaCategorias] = useState<string[]>([]);
  const [listaAgentes, setListaAgentes] = useState<string[]>([]);
  const [agentesCarregados, setAgentesCarregados] = useState(false);
  const seletorAgente = useRef<ControleSeletor>(null);

  const [erros, setErros] = useState<Erros>({});
  const [erroSalvar, setErroSalvar] = useState('');
  const [salvando, setSalvando] = useState(false);

  useEffect(() => {
    buscarApi('/api/categorias-entrada')
      .then((res) => res.json())
      .then((d) => d.sucesso && setListaCategorias(d.categoriasEntrada))
      .catch(() => {});
    const carregarAgentes = () => {
      buscarApi('/api/agentes')
        .then((res) => res.json())
        .then((d) => d.sucesso && setListaAgentes(d.agentes))
        .catch(() => {})
        .finally(() => setAgentesCarregados(true));
    };
    carregarAgentes();
    // Se a conta for cadastrada em outra aba (/agentes), a lista é recarregada ao voltar.
    window.addEventListener('focus', carregarAgentes);
    return () => window.removeEventListener('focus', carregarAgentes);
  }, []);

  // Mesma regra das compras: com uma única conta cadastrada, ela já vem selecionada.
  const agenteEscolhido = agente ?? (listaAgentes.length === 1 ? listaAgentes[0] : '');
  const mesEscolhido = mesReferencia || data.substring(0, 7);

  const limpar = () => {
    setDescricao('');
    setValor('');
    setData(null);
    setHora(null);
    setMesReferencia(null);
    setCategoria('');
    setAgente(null);
    setErros({});
    setErroSalvar('');
    setSalvando(false);
  };

  const validar = () => {
    const novos: Erros = {};
    if (!descricao.trim()) novos.descricao = 'Descreva a entrada.';
    const centavos = paraCentavos(valor);
    if (!valor.trim()) novos.valor = 'Informe o valor.';
    else if (centavos === 0) novos.valor = 'O valor precisa ser maior que zero.';
    if (!data) novos.data = 'Informe a data.';
    setErros(novos);
    return Object.keys(novos).length === 0;
  };

  const salvar = async () => {
    if (!validar()) return;
    setSalvando(true);
    setErroSalvar('');
    const payload = {
      tipo: 'entrada',
      estabelecimento: descricao.trim(),
      valorTotal: centavosParaBR(paraCentavos(valor)!),
      dataEmissao: data,
      horaEmissao: hora,
      mesReferencia: mesEscolhido,
      categoriaEntrada: categoria,
      agenteOrigem: agenteEscolhido,
      items: [],
    };
    try {
      const res = await buscarApi('/api/transacoes', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(payload) });
      if (res.ok) {
        // Com cacheComponents, a rota visitada fica oculta (<Activity>) em vez de desmontar:
        // sem limpar, a próxima visita reabriria esta entrada com o botão carregando.
        limpar();
        router.push('/');
        return;
      }
      const d = await res.json().catch(() => null);
      setErroSalvar(d?.erro || 'Não foi possível salvar a entrada.');
    } catch {
      setErroSalvar('Erro de conexão.');
    }
    setSalvando(false);
  };

  if (!podeRegistrarNo(dadosContexto)) {
    return (
      <Estrutura>
        <div className="max-w-md">
          <h1 className="text-[24px] font-semibold tracking-tight">Registrar entrada</h1>
          {dadosContexto?.contexto.tipo === 'grupo' && dadosContexto.contexto.somenteLeitura ? (
            <Aviso tipo="info" className="mt-4">Este grupo está disponível só para consulta.</Aviso>
          ) : (
            <Aviso tipo="info" className="mt-4" permissao="registrar">
              Você não tem permissão para registrar entradas neste grupo. {pecaAoDono(nomeDonoNo(dadosContexto))}
            </Aviso>
          )}
        </div>
      </Estrutura>
    );
  }

  return (
    <Estrutura semNavInferior>
      <div className="pb-24 md:pb-0 max-w-2xl">
        <h1 className="text-[24px] font-semibold tracking-tight">Registrar entrada</h1>
        <p className="mt-1 text-texto-2">Dinheiro que você recebeu: salário, freela, reembolso, venda, rendimento…</p>

        <div className="mt-8 grid sm:grid-cols-2 gap-x-4 gap-y-5">
          <div className="sm:col-span-2">
            <label htmlFor="descricao" className={rotulo}>Descrição</label>
            <input
              id="descricao"
              value={descricao}
              onChange={(e) => { setDescricao(e.target.value); setErros((x) => ({ ...x, descricao: undefined })); }}
              placeholder="Ex.: Salário de novembro"
              aria-invalid={!!erros.descricao}
              className={`${campo} ${erros.descricao ? 'border-erro' : ''}`}
            />
            {erros.descricao && <p role="alert" className="mt-1.5 text-[13px] text-erro">{erros.descricao}</p>}
          </div>

          <div>
            <label htmlFor="valor" className={rotulo}>Valor (R$)</label>
            <CampoDinheiro
              id="valor"
              valor={valor}
              aoMudar={(v) => { setValor(v); setErros((x) => ({ ...x, valor: undefined })); }}
              aria-invalid={!!erros.valor}
              className={`${campo} ${erros.valor ? 'border-erro' : ''}`}
            />
            {erros.valor && <p role="alert" className="mt-1.5 text-[13px] text-erro">{erros.valor}</p>}
          </div>

          <div>
            <label htmlFor="categoria" className={rotulo}>Categoria</label>
            <SeletorComCriar
              id="categoria"
              valor={categoria}
              aoMudar={setCategoria}
              opcoes={listaCategorias}
              opcaoVazia="Sem categoria"
              rotuloNova="+ Nova categoria de entrada…"
              placeholder="Nome da categoria"
              rota="/api/categorias-entrada/nova"
              aoCriar={(nome) => setListaCategorias((atuais) => ordenarCategorias([...atuais, nome]))}
              className={campo}
            />
            <p className="mt-1.5 text-[13px] text-texto-3">
              <Link href="/categorias/entradas" className="text-acao underline underline-offset-2">Editar categorias de entrada</Link>
            </p>
          </div>

          <div>
            <label htmlFor="data" className={rotulo}>Data do recebimento</label>
            <input
              id="data"
              type="date"
              value={data}
              onChange={(e) => { setData(e.target.value); setErros((x) => ({ ...x, data: undefined })); }}
              aria-invalid={!!erros.data}
              className={`${campo} ${erros.data ? 'border-erro' : ''}`}
            />
            {erros.data && <p role="alert" className="mt-1.5 text-[13px] text-erro">{erros.data}</p>}
          </div>

          <div>
            <label htmlFor="hora" className={rotulo}>Horário <span className="font-normal text-texto-3">(opcional)</span></label>
            <input id="hora" type="time" value={hora} onChange={(e) => setHora(e.target.value)} aria-describedby="hora-dica" className={campo} />
            <p id="hora-dica" className="mt-1.5 text-[13px] text-texto-3">Organiza a ordem dos registros do mesmo dia.</p>
          </div>

          <div>
            <label htmlFor="mes-referencia" className={rotulo}>Conta no mês</label>
            <input
              id="mes-referencia"
              type="month"
              value={mesEscolhido}
              onChange={(e) => setMesReferencia(e.target.value)}
              aria-describedby="mes-referencia-dica"
              className={campo}
            />
            <p id="mes-referencia-dica" className="mt-1.5 text-[13px] text-texto-3">Ex.: o salário de novembro pago em 5 de dezembro conta em novembro.</p>
          </div>

          <div>
            <label htmlFor="agente" className={rotulo}>Recebido em</label>
            <SeletorComCriar
              ref={seletorAgente}
              id="agente"
              valor={agenteEscolhido}
              aoMudar={setAgente}
              opcoes={listaAgentes}
              opcaoVazia="Definir depois"
              rotuloNova="+ Nova conta…"
              placeholder="Nome da conta"
              rota="/api/agentes/nova"
              aoCriar={(nome) => setListaAgentes((atuais) => [...atuais, nome])}
              className={campo}
            />
            {agentesCarregados && listaAgentes.length === 0 && (
              <p className="mt-1.5 text-[13px] text-texto-3">
                Nenhuma conta cadastrada.{' '}
                <button type="button" onClick={() => seletorAgente.current?.abrirNova()} className="text-acao underline underline-offset-2">Cadastrar</button>
              </p>
            )}
          </div>
        </div>

        {erroSalvar && <Aviso tipo="erro" className="mt-6">{erroSalvar}</Aviso>}

        {/* Mobile: rodapé fixo na zona do polegar. Desktop: botão no fim do conteúdo. */}
        <div className="fixed md:static bottom-0 inset-x-0 z-20 bg-superficie md:bg-transparent border-t md:border-0 border-linha px-4 pt-3 pb-seguro md:p-0 md:mt-8 md:flex md:justify-end">
          <Botao onClick={salvar} disabled={salvando} className="w-full md:w-auto min-h-12 md:px-8">
            {salvando ? <><Spinner /> Salvando…</> : 'Salvar entrada'}
          </Botao>
        </div>
      </div>
    </Estrutura>
  );
}
