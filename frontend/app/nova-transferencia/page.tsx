"use client";

import { useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';

import { ChevronIcon } from '../../components/icons';
import { buscarApi } from '../../lib/cliente';
import { centavosParaBR, paraCentavos } from '../../lib/moeda';
import Estrutura from '../../components/Estrutura';
import Aviso from '../../components/Aviso';
import Botao, { Spinner } from '../../components/Botao';
import { nomeDonoNo, podeRegistrarNo, useContexto } from '../../lib/contexto-cliente';
import { pecaAoDono } from '../../lib/permissoes';
import { useAgora, useHoje } from '../../lib/relogio';

const campo = 'w-full min-h-11 rounded-lg border border-linha-forte bg-superficie px-3 text-[15px] outline-none focus:border-acao';
const rotulo = 'block text-[13px] font-medium text-texto-2 mb-1.5';


type Erros = { origem?: string; destino?: string; valor?: string; data?: string };

/**
 * Dinheiro movido entre contas próprias (ex.: conta salário → conta corrente): debita a origem e
 * credita o destino, sem contar como gasto nem como entrada.
 */
export default function NovaTransferencia() {
  const router = useRouter();
  const dadosContexto = useContexto();

  const [origem, setOrigem] = useState('');
  const [destino, setDestino] = useState('');
  const [valor, setValor] = useState('');
  const [descricao, setDescricao] = useState('');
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
  const mesEscolhido = mesReferencia || data.substring(0, 7);

  const [listaAgentes, setListaAgentes] = useState<string[]>([]);
  const [agentesCarregados, setAgentesCarregados] = useState(false);
  const [erros, setErros] = useState<Erros>({});
  const [erroSalvar, setErroSalvar] = useState('');
  const [salvando, setSalvando] = useState(false);

  useEffect(() => {
    const carregarAgentes = () => {
      buscarApi('/api/agentes')
        .then((res) => res.json())
        .then((d) => d.sucesso && setListaAgentes(d.agentes))
        .catch(() => {})
        .finally(() => setAgentesCarregados(true));
    };
    carregarAgentes();
    // "Cadastrar" abre /agentes em outra aba; ao voltar, a lista é recarregada sem perder o formulário.
    window.addEventListener('focus', carregarAgentes);
    return () => window.removeEventListener('focus', carregarAgentes);
  }, []);

  const limparErro = (campoAlterado: keyof Erros) => setErros((x) => ({ ...x, [campoAlterado]: undefined }));

  const limpar = () => {
    setOrigem('');
    setDestino('');
    setValor('');
    setDescricao('');
    setData(null);
    setHora(null);
    setMesReferencia(null);
    setErros({});
    setErroSalvar('');
    setSalvando(false);
  };

  const validar = () => {
    const novos: Erros = {};
    if (!origem) novos.origem = 'Escolha de onde sai o dinheiro.';
    if (!destino) novos.destino = 'Escolha para onde vai o dinheiro.';
    else if (destino === origem) novos.destino = 'Escolha uma conta diferente da de origem.';
    const centavos = paraCentavos(valor);
    if (!valor.trim()) novos.valor = 'Informe o valor.';
    else if (centavos === null) novos.valor = 'Use o formato 1500,00.';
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
      tipo: 'transferencia',
      estabelecimento: descricao.trim(),
      valorTotal: centavosParaBR(paraCentavos(valor)!),
      dataEmissao: data,
      horaEmissao: hora,
      mesReferencia: mesEscolhido,
      agenteOrigem: origem,
      agenteDestino: destino,
      items: [],
    };
    try {
      const res = await buscarApi('/api/transacoes', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(payload) });
      if (res.ok) {
        // Com cacheComponents, a rota visitada fica oculta (<Activity>) em vez de desmontar:
        // sem limpar, a próxima visita reabriria esta transferência com o botão carregando.
        limpar();
        router.push('/');
        return;
      }
      const d = await res.json().catch(() => null);
      setErroSalvar(d?.erro || 'Não foi possível salvar a transferência.');
    } catch {
      setErroSalvar('Erro de conexão.');
    }
    setSalvando(false);
  };

  if (!podeRegistrarNo(dadosContexto)) {
    return (
      <Estrutura>
        <div className="max-w-md">
          <h1 className="text-[24px] font-semibold tracking-tight">Transferir entre contas</h1>
          {dadosContexto?.contexto.tipo === 'grupo' && dadosContexto.contexto.somenteLeitura ? (
            <Aviso tipo="info" className="mt-4">Este grupo está disponível só para consulta.</Aviso>
          ) : (
            <Aviso tipo="info" className="mt-4" permissao="registrar">
              Você não tem permissão para registrar movimentações neste grupo. {pecaAoDono(nomeDonoNo(dadosContexto))}
            </Aviso>
          )}
        </div>
      </Estrutura>
    );
  }

  const seletor = (id: string, valorAtual: string, aoMudar: (v: string) => void, opcoes: string[], erro?: string) => (
    <>
      <div className="relative">
        <select
          id={id}
          value={valorAtual}
          onChange={(e) => aoMudar(e.target.value)}
          aria-invalid={!!erro}
          className={`${campo} appearance-none pr-9 ${erro ? 'border-erro' : ''}`}
        >
          <option value="">Escolher conta…</option>
          {opcoes.map((ag) => <option key={ag} value={ag}>{ag}</option>)}
        </select>
        <ChevronIcon className="absolute right-3 top-1/2 -translate-y-1/2 pointer-events-none text-texto-3" />
      </div>
      {erro && <p role="alert" className="mt-1.5 text-[13px] text-erro">{erro}</p>}
    </>
  );

  return (
    <Estrutura semNavInferior>
      <div className="pb-24 md:pb-0 max-w-2xl">
        <h1 className="text-[24px] font-semibold tracking-tight">Transferir entre contas</h1>
        <p className="mt-1 text-texto-2">
          Dinheiro que você moveu entre suas próprias contas, como da conta salário para a conta corrente. Não conta como gasto nem como entrada.
        </p>

        {agentesCarregados && listaAgentes.length < 2 && (
          <Aviso tipo="alerta" className="mt-6">
            Cadastre pelo menos duas contas para transferir entre elas.{' '}
            <a href="/agentes" target="_blank" rel="noopener" className="font-semibold underline underline-offset-2">Cadastrar agora</a>{' '}
            (abre em outra aba; ao voltar, a lista é atualizada).
          </Aviso>
        )}

        <div className="mt-8 grid sm:grid-cols-2 gap-x-4 gap-y-5">
          <div>
            <label htmlFor="origem" className={rotulo}>De</label>
            {seletor('origem', origem, (v) => { setOrigem(v); limparErro('origem'); }, listaAgentes, erros.origem)}
          </div>
          <div>
            <label htmlFor="destino" className={rotulo}>Para</label>
            {seletor('destino', destino, (v) => { setDestino(v); limparErro('destino'); }, listaAgentes.filter((ag) => ag !== origem), erros.destino)}
          </div>

          <div>
            <label htmlFor="valor" className={rotulo}>Valor (R$)</label>
            <input
              id="valor"
              inputMode="decimal"
              value={valor}
              onChange={(e) => { setValor(e.target.value); limparErro('valor'); }}
              placeholder="0,00"
              aria-invalid={!!erros.valor}
              className={`${campo} tabular-nums ${erros.valor ? 'border-erro' : ''}`}
            />
            {erros.valor && <p role="alert" className="mt-1.5 text-[13px] text-erro">{erros.valor}</p>}
          </div>

          <div>
            <label htmlFor="data" className={rotulo}>Data</label>
            <input
              id="data"
              type="date"
              value={data}
              onChange={(e) => { setData(e.target.value); limparErro('data'); }}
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
            <p id="mes-referencia-dica" className="mt-1.5 text-[13px] text-texto-3">
              Em que mês a transferência aparece no histórico. O saldo das contas muda na data da transferência.
            </p>
          </div>

          <div className="sm:col-span-2">
            <label htmlFor="descricao" className={rotulo}>Descrição <span className="font-normal text-texto-3">(opcional)</span></label>
            <input
              id="descricao"
              value={descricao}
              onChange={(e) => setDescricao(e.target.value)}
              placeholder="Ex.: Reserva de emergência"
              className={campo}
            />
          </div>
        </div>

        {erroSalvar && <Aviso tipo="erro" className="mt-6">{erroSalvar}</Aviso>}

        {/* Mobile: rodapé fixo na zona do polegar. Desktop: botão no fim do conteúdo. */}
        <div className="fixed md:static bottom-0 inset-x-0 z-20 bg-superficie md:bg-transparent border-t md:border-0 border-linha px-4 pt-3 pb-seguro md:p-0 md:mt-8 md:flex md:justify-end">
          <Botao onClick={salvar} disabled={salvando} className="w-full md:w-auto min-h-12 md:px-8">
            {salvando ? <><Spinner /> Salvando…</> : 'Salvar transferência'}
          </Botao>
        </div>
      </div>
    </Estrutura>
  );
}
