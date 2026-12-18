import { BullModule } from "@nestjs/bull";
import { Module } from "@nestjs/common";
import { ConfigModule, ConfigService } from "@nestjs/config";
import { MongooseModule } from "@nestjs/mongoose";
import { ADMIN_EMAIL_QUEUE } from "../../common/constants/admin-email.constant";
import { AppMailerModule } from "../../common/mailer/mailer.module";
import {
  AdminEmailCampaign,
  AdminEmailCampaignSchema,
} from "../../database/schemas/admin-email-campaign.schema";
import {
  AdminEmailEvent,
  AdminEmailEventSchema,
} from "../../database/schemas/admin-email-event.schema";
import {
  AdminEmailRecipient,
  AdminEmailRecipientSchema,
} from "../../database/schemas/admin-email-recipient.schema";
import { Vendor, VendorSchema } from "../../database/schemas/vendor.schema";
import { UploadModule } from "../upload/upload.module";
import { AdminEmailController } from "./admin-email.controller";
import { AdminEmailProcessor } from "./admin-email.processor";
import { SendgridWebhookController } from "./sendgrid-webhook.controller";
import { AdminEmailAudienceService } from "./services/admin-email-audience.service";
import { AdminEmailService } from "./services/admin-email.service";
import { SendgridWebhookService } from "./services/sendgrid-webhook.service";

/**
 * Bulk email from the admin panel to vendors, with SendGrid tracking.
 * Uses its own queue so a large send can't hold up transactional emails
 * (verification, password reset) on "email-queue".
 */
@Module({
  imports: [
    MongooseModule.forFeature([
      { name: AdminEmailCampaign.name, schema: AdminEmailCampaignSchema },
      { name: AdminEmailRecipient.name, schema: AdminEmailRecipientSchema },
      { name: AdminEmailEvent.name, schema: AdminEmailEventSchema },
      { name: Vendor.name, schema: VendorSchema },
    ]),
    BullModule.registerQueueAsync({
      name: ADMIN_EMAIL_QUEUE,
      imports: [ConfigModule],
      inject: [ConfigService],
      useFactory: (config: ConfigService) => {
        const perSecond = Number(
          config.get<string>("ADMIN_EMAIL_SEND_RATE_PER_SECOND"),
        );
        return {
          limiter: {
            max: Number.isInteger(perSecond) && perSecond > 0 ? perSecond : 10,
            duration: 1000,
          },
        };
      },
    }),
    AppMailerModule,
    UploadModule,
  ],
  controllers: [AdminEmailController, SendgridWebhookController],
  providers: [
    AdminEmailService,
    AdminEmailAudienceService,
    AdminEmailProcessor,
    SendgridWebhookService,
  ],
})
export class AdminEmailModule {}
