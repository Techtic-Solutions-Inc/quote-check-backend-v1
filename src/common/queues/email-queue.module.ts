import { Module } from "@nestjs/common";
import { BullModule } from "@nestjs/bull";
import { EmailQueueProcessor } from "./email-queue.processor";
import { EmailQueueService } from "./email-queue.service";
import { EmailService } from "../services/email.service";
import { AppMailerModule } from "../mailer/mailer.module";

@Module({
  imports: [
    BullModule.registerQueue({
      name: "email-queue",
    }),
    AppMailerModule,
  ],
  providers: [EmailQueueProcessor, EmailQueueService, EmailService],
  exports: [EmailQueueService, EmailService],
})
export class EmailQueueModule {}
