// Avaliação de força da senha, usada no cliente (medidor) e no servidor (recusa as muito fracas).
// Heurística leve e sem dependência: comprimento, variedade, padrões óbvios e senhas comuns.

export const TAMANHO_MINIMO_SENHA = 8;
// bcrypt só considera os primeiros 72 bytes; limitar evita senhas "diferentes" equivalentes.
export const TAMANHO_MAXIMO_SENHA = 72;

export type NivelSenha = 0 | 1 | 2 | 3 | 4;

export type AvaliacaoSenha = {
  /** 0 = muito fraca (recusada), 1 = fraca, 2 = razoável, 3 = boa, 4 = forte. */
  nivel: NivelSenha;
  rotulo: string;
  /** Sugestões, da mais importante para a menos. */
  dicas: string[];
};

const ROTULOS: Record<NivelSenha, string> = {
  0: 'Muito fraca',
  1: 'Fraca',
  2: 'Razoável',
  3: 'Boa',
  4: 'Forte',
};

// Senhas e bases muito usadas (globais e brasileiras). Comparadas sem acentos, em minúsculas e
// sem os dígitos/símbolos do fim ("Senha@2026" → "senha").
const COMUNS = new Set([
  '123456', '1234567', '12345678', '123456789', '1234567890', '0123456789', '987654321', '87654321',
  '11111111', '00000000', '12341234', '12121212', '11223344', '112233', '123123', '123123123',
  '147258369', '159753', '159357', '741852963', '963852741', '13579', '102030', '10203040',
  'password', 'passw0rd', 'password1', 'pass', 'qwerty', 'qwertyuiop', 'qwerty123', 'asdfghjkl',
  'asdf', 'zxcvbnm', 'azerty', 'abc123', 'abcdef', 'abcd1234', 'letmein', 'welcome', 'admin',
  'administrator', 'root', 'login', 'master', 'secret', 'iloveyou', 'monkey', 'dragon', 'football',
  'baseball', 'princess', 'sunshine', 'shadow', 'superman', 'batman', 'trustno1', 'starwars',
  'whatever', 'freedom', 'hello', 'charlie', 'michael', 'jordan', 'jennifer', 'hunter', 'killer',
  'pokemon', 'naruto', 'minecraft', 'google', 'facebook', 'instagram', 'senha', 'minhasenha',
  'senhaforte', 'senhasegura', 'mudar', 'mudarsenha', 'trocar', 'acesso', 'entrar', 'usuario',
  'teste', 'testando', 'brasil', 'brazil', 'saopaulo', 'riodejaneiro', 'flamengo', 'corinthians',
  'palmeiras', 'santos', 'gremio', 'cruzeiro', 'vasco', 'botafogo', 'fluminense', 'internacional',
  'atletico', 'saopaulofc', 'mengao', 'timao', 'verdao', 'deus', 'deusefiel', 'jesus', 'jesuscristo',
  'amor', 'meuamor', 'teamo', 'amorzinho', 'familia', 'felicidade', 'saudade', 'paz', 'vida',
  'futebol', 'gatinho', 'gatinha', 'princesa', 'beleza', 'chocolate', 'morango', 'banana', 'abacaxi',
  'estrela', 'flores', 'anjo', 'vitoria', 'sucesso', 'dinheiro', 'financas', 'finscan', 'mercado',
  'nubank', 'itau', 'bradesco', 'santander', 'caixa', 'bancodobrasil', 'joao', 'maria', 'jose',
  'ana', 'pedro', 'lucas', 'gabriel', 'rafael', 'mateus', 'julia', 'beatriz', 'fernanda', 'camila',
]);

const SEQUENCIAS = ['abcdefghijklmnopqrstuvwxyz', '0123456789', 'qwertyuiop', 'asdfghjkl', 'zxcvbnm'];

function normalizar(texto: string): string {
  return texto.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();
}

/** Base da senha para a comparação com a lista: sem símbolos e sem dígitos no começo/fim. */
function base(senha: string): string {
  return normalizar(senha).replace(/[^a-z0-9]/g, '').replace(/^\d+(?=[a-z])/, '').replace(/(?<=[a-z])\d+$/, '');
}

/** Maior trecho em sequência (crescente ou decrescente) das listas acima, como "1234" ou "dcba". */
function maiorSequencia(senha: string): number {
  const s = normalizar(senha);
  let maior = 0;
  for (const seq of SEQUENCIAS) {
    for (const ordem of [seq, [...seq].reverse().join('')]) {
      let atual = 1;
      for (let i = 1; i < s.length; i++) {
        const anterior = ordem.indexOf(s[i - 1]);
        atual = anterior >= 0 && ordem[anterior + 1] === s[i] ? atual + 1 : 1;
        maior = Math.max(maior, atual);
      }
    }
  }
  return maior;
}

/** Partes do nome e do e-mail com 3+ letras (ex.: "maria", "silva", "msilva"). */
function partesPessoais(nome?: string, email?: string): string[] {
  const partes = [...normalizar(nome ?? '').split(/\s+/), ...normalizar(email ?? '').split('@')[0].split(/[^a-z0-9]+/)];
  return partes.filter((p) => p.length >= 3);
}

export function avaliarSenha(senha: string, pessoal: { nome?: string; email?: string } = {}): AvaliacaoSenha {
  const dicas: string[] = [];
  const s = normalizar(senha);

  if (senha.length < TAMANHO_MINIMO_SENHA) {
    return { nivel: 0, rotulo: ROTULOS[0], dicas: [`Use pelo menos ${TAMANHO_MINIMO_SENHA} caracteres.`] };
  }

  const b = base(senha);
  const comum = COMUNS.has(s) || COMUNS.has(b) || /^(.)\1+$/.test(b) || /^(.{1,4})\1+$/.test(s);
  if (comum) {
    return { nivel: 0, rotulo: ROTULOS[0], dicas: ['Essa senha é muito comum ou repetitiva. Escolha outra.'] };
  }

  const pessoalNaSenha = partesPessoais(pessoal.nome, pessoal.email).some((p) => s.includes(p));
  if (pessoalNaSenha && b.length <= 12) {
    return { nivel: 0, rotulo: ROTULOS[0], dicas: ['Não use seu nome ou e-mail na senha.'] };
  }

  const tipos = [/[a-z]/, /[A-Z]/, /\d/, /[^A-Za-z0-9]/].filter((r) => r.test(senha)).length;
  let pontos = 0;
  if (senha.length >= 10) pontos++;
  if (senha.length >= 14) pontos++;
  if (senha.length >= 18) pontos++;
  if (tipos >= 2) pontos++;
  if (tipos >= 3) pontos++;
  if (tipos === 4) pontos++;

  if (maiorSequencia(senha) >= 4) {
    pontos -= 2;
    dicas.push('Evite sequências como "1234" ou "abcd".');
  }
  if (/(.)\1\1/.test(senha)) {
    pontos--;
    dicas.push('Evite repetir o mesmo caractere.');
  }
  if (pessoalNaSenha) {
    pontos--;
    dicas.push('Evite usar seu nome ou e-mail.');
  }
  if (senha.length < 14) dicas.push('Senhas mais longas são mais seguras; uma frase curta funciona bem.');
  if (tipos < 3) dicas.push('Misture letras maiúsculas, minúsculas, números e símbolos.');

  const nivel = Math.max(1, Math.min(4, Math.round(pontos * 0.7))) as NivelSenha;
  return { nivel, rotulo: ROTULOS[nivel], dicas: nivel === 4 ? [] : dicas };
}
