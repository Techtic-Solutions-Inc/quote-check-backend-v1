import {
  BadRequestException,
  ForbiddenException,
  Injectable,
  Logger,
  ServiceUnavailableException,
} from "@nestjs/common";
import { ConfigService } from "@nestjs/config";
import { InjectModel } from "@nestjs/mongoose";
import { KeyObject } from "crypto";
import { Model } from "mongoose";
import { ADMIN_EMAIL_LIMITS } from "../../../common/constants/admin-email.constant";
import { AdminEmailEvent } from "../../../database/schemas/admin-email-event.schema";
import { AdminEmailRecipient } from "../../../database/schemas/admin-email-recipient.schema";
import {
  buildRecipientUpdates,
  ParsedAdminEmailEvent,
  parseAdminEmailEvent,
  parseSendgridVerificationKey,
  SendgridEvent,
  verifySendgridSignature,
} from "../utils/sendgrid-webhook.util";

export interface WebhookResult {
  received: number;
  processed: number;
  duplicates: number;
  ignored: number;
}

@Injectable()
export class SendgridWebhookService {
  private readonly logger = new Logger(SendgridWebhookService.name);
  private readonly publicKey?: KeyObject;
  private readonly allowUnsigned: boolean;

  constructor(
    @InjectModel(AdminEmailEvent.name)
    private readonly eventModel: Model<AdminEmailEvent>,
    @InjectModel(AdminEmailRecipient.name)
    private readonly recipientModel: Model<AdminEmailRecipient>,
    configService: ConfigService,
  ) {
    const key = configService.get<string>("SENDGRID_WEBHOOK_VERIFICATION_KEY");
    if (key?.trim()) {
      try {
        this.publicKey = parseSendgridVerificationKey(key);
      } catch (error) {
        this.logger.error(
          `SENDGRID_WEBHOOK_VERIFICATION_KEY is not a valid public key: ${error?.message}`,
        );
      }
    }

    // Development convenience only; ignored in production.
    this.allowUnsigned =
      configService.get<string>("NODE_ENV") !== "production" &&
      configService.get<string>("SENDGRID_WEBHOOK_ALLOW_UNSIGNED") === "true";

    if (!this.publicKey && !this.allowUnsigned) {
      this.logger.warn(
        "SendGrid Event Webhook is disabled: set SENDGRID_WEBHOOK_VERIFICATION_KEY to enable email tracking.",
      );
    } else if (!this.publicKey) {
      this.logger.warn(
        "SendGrid Event Webhook accepts UNSIGNED requests (SENDGRID_WEBHOOK_ALLOW_UNSIGNED=true). Development only.",
      );
    }
  }

  verifyRequest(
    rawBody: Buffer | undefined,
    signature: string | undefined,
    timestamp: string | undefined,
  ): void {
    if (this.publicKey) {
      if (!rawBody || !verifySendgridSignature(this.publicKey, rawBody, signature, timestamp)) {
        throw new ForbiddenException("Invalid webhook signature.");
      }
      return;
    }
    if (this.allowUnsigned) return;

    // 503 so SendGrid keeps retrying until the key is configured.
    throw new ServiceUnavailableException("Webhook verification is not configured.");
  }

  async handleEvents(body: unknown): Promise<WebhookResult> {
    if (!Array.isArray(body)) {
      throw new BadRequestException("Expected an array of events.");
    }
    if (body.length > ADMIN_EMAIL_LIMITS.MAX_WEBHOOK_EVENTS_PER_REQUEST) {
      throw new BadRequestException("Too many events in one request.");
    }

    const result: WebhookResult = {
      received: body.length,
      processed: 0,
      duplicates: 0,
      ignored: 0,
    };

    for (const raw of body as SendgridEvent[]) {
      const evt = parseAdminEmailEvent(raw);
      if (!evt) {
        result.ignored++;
        continue;
      }

      const outcome = await this.applyEvent(evt);
      if (outcome === "duplicate") result.duplicates++;
      else if (outcome === "applied") result.processed++;
      else result.ignored++;
    }

    if (result.processed > 0 || result.duplicates > 0) {
      this.logger.log(
        `SendGrid webhook: ${result.processed} processed, ${result.duplicates} duplicate, ${result.ignored} ignored`,
      );
    }
    return result;
  }

  /**
   * The event row is written first with applied=false and flipped once the
   * recipient is updated, so a crash in between is fixed by SendGrid's retry
   * instead of the event being skipped as a duplicate.
   */
  private async applyEvent(
    evt: ParsedAdminEmailEvent,
  ): Promise<"applied" | "duplicate" | "unknown_recipient"> {
    const recipientExists = await this.recipientModel.exists({
      _id: evt.recipient_id,
      campaign_id: evt.campaign_id,
      email: evt.email,
    });
    if (!recipientExists) return "unknown_recipient";

    let existing: { applied?: boolean } | null;
    try {
      existing = await this.eventModel
        .findOneAndUpdate(
          { sg_event_id: evt.sg_event_id },
          { $setOnInsert: { ...evt, applied: false } },
          { upsert: true, new: false, lean: true },
        )
        .exec();
    } catch (error) {
      // Two deliveries of the same event racing each other.
      if (error?.code === 11000) return "duplicate";
      throw error;
    }

    if (existing?.applied) return "duplicate";

    const ops = buildRecipientUpdates(evt);
    if (ops.length > 0) {
      await this.recipientModel.bulkWrite(ops as any[], { ordered: false });
    }
    await this.eventModel.updateOne(
      { sg_event_id: evt.sg_event_id },
      { $set: { applied: true } },
    );
    return "applied";
  }
}
