import nodemailer, { type Transporter } from 'nodemailer';
import { env } from '../config/env.js';
import { logger } from './logger.js';

export interface Mail {
  to: string;
  subject: string;
  text: string;
}

let transport: Transporter | null = null;

/**
 * One SMTP transport for the process. Point it at a local capture server for
 * development (Maildev on 127.0.0.1:1025) or at a real relay in production.
 */
function getTransport(): Transporter {
  if (!transport) {
    transport = nodemailer.createTransport({
      host: env.SMTP_HOST,
      port: env.SMTP_PORT,
      secure: env.SMTP_SECURE,
      auth:
        env.SMTP_USER && env.SMTP_PASS ? { user: env.SMTP_USER, pass: env.SMTP_PASS } : undefined,
      connectionTimeout: 10_000,
      greetingTimeout: 10_000,
      socketTimeout: 20_000,
    });
  }
  return transport;
}

export async function sendMail(mail: Mail): Promise<void> {
  const info = await getTransport().sendMail({ from: env.MAIL_FROM, ...mail });
  // The recipient address is a HIPAA identifier. Keep it out of the log line.
  logger.info(
    { subject: mail.subject, messageId: info.messageId, smtpHost: env.SMTP_HOST },
    'mail accepted by SMTP server',
  );
}
