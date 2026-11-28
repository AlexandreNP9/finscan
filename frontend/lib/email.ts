import 'server-only';
import nodemailer, { type Transporter } from 'nodemailer';

// Envio de e-mail por SMTP (nodemailer). Tudo opcional: sem SMTP_HOST, a mensagem vai para o log do
// servidor (`docker compose logs -f app` ou o terminal do `pnpm dev`), o que basta em
// desenvolvimento e demonstração.

export type Email = { para: string; assunto: string; texto: string; html: string };

let transporte: Transporter | undefined;

export function smtpConfigurado(): boolean {
  return Boolean(process.env.SMTP_HOST);
}

function obterTransporte(): Transporter {
  if (transporte) return transporte;
  const porta = Number(process.env.SMTP_PORT || 587);
  transporte = nodemailer.createTransport({
    host: process.env.SMTP_HOST,
    port: porta,
    // 465 = TLS direto; nas outras portas o nodemailer sobe para TLS com STARTTLS quando o servidor oferece.
    secure: porta === 465,
    auth: process.env.SMTP_USER ? { user: process.env.SMTP_USER, pass: process.env.SMTP_PASS ?? '' } : undefined,
  });
  return transporte;
}

/** Envia o e-mail; sem SMTP configurado, só registra o conteúdo no log. Lança se o envio falhar. */
export async function enviarEmail({ para, assunto, texto, html }: Email): Promise<void> {
  if (!smtpConfigurado()) {
    console.info(`[e-mail não enviado: SMTP não configurado]\nPara: ${para}\nAssunto: ${assunto}\n\n${texto}\n`);
    return;
  }
  await obterTransporte().sendMail({
    from: process.env.SMTP_FROM || process.env.SMTP_USER,
    to: para,
    subject: assunto,
    text: texto,
    html,
  });
}
