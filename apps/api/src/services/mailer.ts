import type { FastifyBaseLogger } from "fastify";
import nodemailer from "nodemailer";

export interface Mail {
  to: string;
  subject: string;
  text: string;
}

export interface Mailer {
  send(mail: Mail): Promise<void>;
  /** Mails sent so far; only kept when the mailer was created with `keep`. */
  readonly sent: Mail[];
}

export function createMailer(options: { smtpUrl?: string; from: string; log: FastifyBaseLogger; keep?: boolean }): Mailer {
  const transport = options.smtpUrl ? nodemailer.createTransport(options.smtpUrl) : null;
  const sent: Mail[] = [];
  return {
    sent,
    async send(mail) {
      if (options.keep) sent.push(mail);
      if (transport) await transport.sendMail({ from: options.from, ...mail });
      else options.log.info({ mail }, "SMTP_URL not set, email not sent");
    },
  };
}
