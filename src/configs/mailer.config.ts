import { MailerOptions } from "@nestjs-modules/mailer";
import { HandlebarsAdapter } from "@nestjs-modules/mailer/dist/adapters/handlebars.adapter";
import { join } from "path";
import { config } from "dotenv";
config();
const templateDir = join(process.cwd(), "src", "common", "templates");

export const mailerConfig: MailerOptions = {
  transport: {
    host: process.env.MAIL_HOST || "smtp.gmail.com",
    port: parseInt(process.env.MAIL_PORT) || 587,
    secure: false, // true for 465, false for other ports
    auth: {
      user: process.env.MAIL_USER || "your-email@gmail.com",
      pass: process.env.MAIL_PASS || "your-app-password",
    },
  },
  defaults: {
    from: `"QuoteCheckIt.com" <${process.env.MAIL_FROM || process.env.MAIL_USER || "noreply@quotecheckit.com"}>`,
  },
  template: {
    dir: templateDir,
    adapter: new HandlebarsAdapter(),
    options: {
      strict: false,
    },
  },
};
