"use client";

import { useLayoutEffect, useRef, type ComponentProps } from 'react';
import { centavosComSinalParaBR, paraCentavos, paraCentavosComSinal } from '../lib/moeda';

// 999.999.999,99: mantém os centavos bem dentro do inteiro seguro do JS.
const MAX_DIGITOS = 11;
const milhar = new Intl.NumberFormat('pt-BR');
const MENOS = /[-−]/g;

/** Lê o valor no formato da API ("-120,50", '' = vazio) → sinal + centavos. */
function ler(valor: string): { negativo: boolean; centavos: number } {
  const negativo = /^[-−]/.test(valor);
  return { negativo, centavos: paraCentavos(negativo ? valor.slice(1) : valor) ?? 0 };
}

/** Sinal + centavos → valor no formato da API: '' quando zero e positivo; "-0,00" guarda o sinal escolhido antes dos dígitos. */
function emitir(negativo: boolean, centavos: number): string {
  if (centavos === 0) return negativo ? '-0,00' : '';
  return centavosComSinalParaBR(negativo ? -centavos : centavos);
}

/** 123450 → "1.234,50" (com separador de milhar, só na tela). */
function exibir(negativo: boolean, centavos: number): string {
  const inteiro = milhar.format(Math.floor(centavos / 100));
  return `${negativo ? '-' : ''}${inteiro},${String(centavos % 100).padStart(2, '0')}`;
}

type Props = Omit<ComponentProps<'input'>, 'value' | 'onChange' | 'type' | 'inputMode'> & {
  /** Valor no formato da API ("120,50"; com `permitirNegativo`, "-120,50"); '' = vazio. */
  valor: string;
  aoMudar: (valor: string) => void;
  /** Aceita negativo: a tecla "-" e o botão ± trocam o sinal. */
  permitirNegativo?: boolean;
};

/**
 * Campo de R$ que se digita pelos centavos (#138): cada dígito entra pela direita
 * ("1" → 0,01, "2" → 0,12, "0" → 1,20), Backspace tira o último e colar "R$ 12,50" vira 12,50.
 * O cursor fica sempre no fim; quantidades (3 casas) não usam este campo.
 */
export default function CampoDinheiro({ valor, aoMudar, permitirNegativo = false, className = '', onFocus, onClick, onSelect, onPaste, ...resto }: Props) {
  const ref = useRef<HTMLInputElement>(null);
  const { negativo, centavos } = ler(valor);
  const texto = valor ? exibir(negativo, centavos) : '';

  const cursorNoFim = () => {
    const el = ref.current;
    if (!el || document.activeElement !== el) return;
    const fim = el.value.length;
    if (el.selectionStart !== fim || el.selectionEnd !== fim) el.setSelectionRange(fim, fim);
  };

  // Depois de cada mudança o React reescreve o texto (pontos e vírgula mudam de lugar): volta o cursor para o fim.
  useLayoutEffect(cursorNoFim, [texto]);

  const mudar = (bruto: string) => {
    const digitos = bruto.replace(/\D/g, '').replace(/^0+/, '').slice(0, MAX_DIGITOS);
    // Um "-" digitado soma-se ao que já estava: dois se anulam (assim a tecla "-" alterna o sinal).
    const sinal = permitirNegativo && (bruto.match(MENOS)?.length ?? 0) % 2 === 1;
    aoMudar(emitir(sinal, Number(digitos || '0')));
  };

  return (
    <div className={permitirNegativo ? 'flex items-end gap-1.5' : 'contents'}>
      <input
        {...resto}
        ref={ref}
        type="text"
        inputMode="numeric"
        autoComplete="off"
        value={texto}
        placeholder="0,00"
        onChange={(e) => mudar(e.target.value)}
        onPaste={(e) => {
          onPaste?.(e);
          const colado = e.clipboardData.getData('text');
          // Valor completo ("12,50", "R$ 1.234,50", "-80"): usa como está, em vez de empurrar os dígitos.
          const lido = permitirNegativo ? paraCentavosComSinal(colado) : paraCentavos(colado.trim());
          if (lido === null) return;
          e.preventDefault();
          aoMudar(emitir(lido < 0, Math.min(Math.abs(lido), 10 ** MAX_DIGITOS - 1)));
        }}
        onFocus={(e) => { onFocus?.(e); requestAnimationFrame(cursorNoFim); }}
        onClick={(e) => { onClick?.(e); cursorNoFim(); }}
        onSelect={(e) => {
          onSelect?.(e);
          // Seleção de um trecho (ex.: selecionar tudo para apagar) é permitida; só o cursor solto vai para o fim.
          const el = e.currentTarget;
          if (el.selectionStart === el.selectionEnd) cursorNoFim();
        }}
        className={`${className} tabular-nums`}
      />
      {permitirNegativo && (
        <button
          type="button"
          onClick={() => { aoMudar(emitir(!negativo, centavos)); ref.current?.focus(); }}
          aria-label={negativo ? 'Tornar positivo' : 'Tornar negativo'}
          aria-pressed={negativo}
          title="Trocar o sinal"
          className="min-h-11 min-w-11 shrink-0 rounded-lg border border-linha-forte bg-superficie text-[17px] text-texto-2 hover:text-texto"
        >
          ±
        </button>
      )}
    </div>
  );
}
