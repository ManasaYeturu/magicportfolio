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

class DevAndTestMailer implements Mailer {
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

  private dispatch(message: EmailMessage): void {
    if (env.nodeEnv === "test") {
      testOutbox.push(message);
      return;
    }

    if (!env.isProduction) {
      console.info(
        `[MagicPortfolio Mailer] (${message.kind}) To: ${message.to} | Subject: ${message.subject} | URL: ${message.url}`
      );
      return;
    }

    // Production SMTP/API provider will be wired in Phase 9.
    console.warn(
      `[MagicPortfolio Mailer] Production email provider not configured; skipped ${message.kind} email to ${message.to}`
    );
  }

  async sendVerificationEmail(to: string, token: string): Promise<void> {
    const url = this.buildVerificationUrl(token);
    this.dispatch({
      to,
      subject: "Verify your MagicPortfolio email address",
      text: `Verify your email by opening: ${url}`,
      url,
      token,
      kind: "verification",
    });
  }

  async sendPasswordResetEmail(to: string, token: string): Promise<void> {
    const url = this.buildResetUrl(token);
    this.dispatch({
      to,
      subject: "Reset your MagicPortfolio password",
      text: `Reset your password by opening: ${url}`,
      url,
      token,
      kind: "password_reset",
    });
  }
}

export const mailer: Mailer = new DevAndTestMailer();
