"use client";

import { useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';
import Estrutura from '../../components/Estrutura';
import Aviso from '../../components/Aviso';
import FormularioManual from '../nova-transacao/FormularioManual';
import { buscarApi } from '../../lib/cliente';
import { nomeDonoNo, podeRegistrarNo, useContexto } from '../../lib/contexto-cliente';
import { pecaAoDono } from '../../lib/permissoes';

/** Gasto sem nota fiscal, direto do menu "Registrar" (o mesmo formulário de /nova-transacao). */
export default function NovoGasto() {
  const router = useRouter();
  const dadosContexto = useContexto();
  const [listaAgentes, setListaAgentes] = useState<string[]>([]);
  const [agentesCarregados, setAgentesCarregados] = useState(false);
  // Com cacheComponents, a rota visitada fica oculta (<Activity>) em vez de desmontar: trocar a
  // chave depois de salvar recria o formulário vazio para a próxima visita.
  const [versao, setVersao] = useState(0);

  useEffect(() => {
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

  if (!podeRegistrarNo(dadosContexto)) {
    return (
      <Estrutura>
        <div className="max-w-md">
          <h1 className="text-[24px] font-semibold tracking-tight">Registrar gasto</h1>
          {dadosContexto?.contexto.tipo === 'grupo' && dadosContexto.contexto.somenteLeitura ? (
            <Aviso tipo="info" className="mt-4">Este grupo está disponível só para consulta.</Aviso>
          ) : (
            <Aviso tipo="info" className="mt-4" permissao="registrar">
              Você não tem permissão para registrar compras neste grupo. {pecaAoDono(nomeDonoNo(dadosContexto))}
            </Aviso>
          )}
        </div>
      </Estrutura>
    );
  }

  return (
    <Estrutura semNavInferior>
      <FormularioManual
        key={versao}
        listaAgentes={listaAgentes}
        agentesCarregados={agentesCarregados}
        aoCriarAgente={(nome) => setListaAgentes((atuais) => [...atuais, nome])}
        aoVoltar={() => router.back()}
        aoSalvar={() => {
          setVersao((v) => v + 1);
          router.push('/');
        }}
      />
    </Estrutura>
  );
}
