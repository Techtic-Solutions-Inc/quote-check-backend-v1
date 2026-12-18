import { Module } from "@nestjs/common";
import { MailerModule } from "@nestjs-modules/mailer";
import { mailerConfig } from "../../configs/mailer.config";

@Module({
  imports: [MailerModule.forRoot(mailerConfig)],
  exports: [MailerModule],
})
export class AppMailerModule {}
