import { NextResponse, connection } from 'next/server';
import { contarOutrasSessoes, exigirUsuario } from '../../../lib/auth';
import { atualizarNome } from '../../../lib/db/repositorio';
import { respostaDeErro } from '../../../lib/api';

export async function GET() {
  // Evita que o GET seja pré-renderizado no build (cacheComponents) e tente acessar o banco.
  await connection();
  try {
    const usuario = await exigirUsuario();
    return NextResponse.json({ sucesso: true, usuario, outrasSessoes: await contarOutrasSessoes() });
  } catch (error) {
    return respostaDeErro(error, 'Erro ao ler a conta');
  }
}

export async function PUT(request: Request) {
  try {
    const usuario = await exigirUsuario();
    const { nome } = await request.json();
    return NextResponse.json({ sucesso: true, usuario: await atualizarNome(usuario.id, nome) });
  } catch (error) {
    return respostaDeErro(error, 'Erro ao salvar o nome');
  }
}
