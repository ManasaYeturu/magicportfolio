import nodemailer, { type Transporter } from "nodemailer";
import { env } from "../config/env.js";

export interface EmailMessage {
  to: string;
  subject: string;
  text: string;
  url: string;
  token: string;
  kind: "verification" | "password_reset";
}

export interface Mailer {
  sendVerificationEmail(to: string, token: string): Promise<void>;
  sendPasswordResetEmail(to: string, token: string): Promise<void>;
}

const testOutbox: EmailMessage[] = [];

export function getTestOutbox(): readonly EmailMessage[] {
  return testOutbox;
}

export function clearTestOutbox(): void {
  testOutbox.length = 0;
}

let cachedTransporter: Transporter | null = null;

function getSmtpTransporter(): Transporter | null {
  if (!env.smtpHost || !env.smtpUser || !env.smtpPass) {
    return null;
  }
  if (!cachedTransporter) {
    cachedTransporter = nodemailer.createTransport({
      host: env.smtpHost,
      port: env.smtpPort,
      secure: env.smtpSecure,
      auth: {
        user: env.smtpUser,
        pass: env.smtpPass,
      },
    });
  }
  return cachedTransporter;
}

class AppMailer implements Mailer {
  private buildVerificationUrl(token: string): string {
    const url = new URL("/verify-email", env.appUrl);
    url.searchParams.set("token", token);
    return url.toString();
  }

  private buildResetUrl(token: string): string {
    const url = new URL("/reset-password", env.appUrl);
    url.searchParams.set("token", token);
    return url.toString();
  }

  private async dispatch(message: EmailMessage): Promise<void> {
    if (env.nodeEnv === "test") {
      testOutbox.push(message);
      return;
    }

    const transporter = getSmtpTransporter();
    if (transporter) {
      await transporter.sendMail({
        from: env.emailFrom,
        to: message.to,
        subject: message.subject,
        text: message.text,
      });
      return;
    }

    if (!env.isProduction) {
      console.info(
        `[MagicPortfolio Mailer] (${message.kind}) To: ${message.to} | Subject: ${message.subject} | URL: ${message.url}`
      );
      return;
    }

    console.warn(
      `[MagicPortfolio Mailer] SMTP not configured; skipped ${message.kind} email to ${message.to}`
    );
  }

  async sendVerificationEmail(to: string, token: string): Promise<void> {
    const url = this.buildVerificationUrl(token);
    await this.dispatch({
      to,
      subject: "Verify your MagicPortfolio email address",
      text: `Welcome to MagicPortfolio!\n\nVerify your email by opening this link:\n${url}\n\nThis link expires in 24 hours.`,
      url,
      token,
      kind: "verification",
    });
  }

  async sendPasswordResetEmail(to: string, token: string): Promise<void> {
    const url = this.buildResetUrl(token);
    await this.dispatch({
      to,
      subject: "Reset your MagicPortfolio password",
      text: `Reset your MagicPortfolio password by opening this link:\n${url}\n\nThis link expires in 1 hour. If you did not request this, you can ignore this email.`,
      url,
      token,
      kind: "password_reset",
    });
  }
}

export const mailer: Mailer = new AppMailer();
