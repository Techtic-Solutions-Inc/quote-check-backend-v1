import { Module } from "@nestjs/common";
import { MongooseModule } from "@nestjs/mongoose";
import { ContactFormController } from "./contact.controller";
import { ContactFormService } from "./contact.service";
import {
  ContactForm,
  ContactFormSchema,
} from "../../database/schemas/contact-form.schema";
import { EmailQueueModule } from "../../common/queues/email-queue.module";

@Module({
  imports: [
    MongooseModule.forFeature([
      { name: ContactForm.name, schema: ContactFormSchema },
    ]),
    EmailQueueModule,
  ],
  controllers: [ContactFormController],
  providers: [ContactFormService],
  exports: [ContactFormService],
})
export class ContactFormModule {}
