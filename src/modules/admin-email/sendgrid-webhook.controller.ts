import {
  BadRequestException,
  Controller,
  Headers,
  HttpCode,
  HttpStatus,
  Post,
  RawBodyRequest,
  Req,
} from "@nestjs/common";
import { ApiExcludeEndpoint, ApiTags } from "@nestjs/swagger";
import { Request } from "express";
import { SendgridWebhookService } from "./services/sendgrid-webhook.service";
import {
  SENDGRID_SIGNATURE_HEADER,
  SENDGRID_TIMESTAMP_HEADER,
} from "./utils/sendgrid-webhook.util";

/**
 * SendGrid Event Webhook: POST /api/webhooks/sendgrid/events
 * Public (SendGrid calls it), so every request must carry a valid signature.
 * main.ts gives this path express.raw(), so req.body is the raw Buffer.
 */
@ApiTags("SendGrid Webhooks")
@Controller("webhooks/sendgrid")
export class SendgridWebhookController {
  constructor(private readonly webhookService: SendgridWebhookService) {}

  @Post("events")
  @HttpCode(HttpStatus.OK)
  @ApiExcludeEndpoint()
  async handleEvents(
    @Req() req: RawBodyRequest<Request>,
    @Headers(SENDGRID_SIGNATURE_HEADER) signature: string | undefined,
    @Headers(SENDGRID_TIMESTAMP_HEADER) timestamp: string | undefined,
  ) {
    const rawBody = Buffer.isBuffer(req.body) ? req.body : req.rawBody;
    this.webhookService.verifyRequest(rawBody, signature, timestamp);

    let events: unknown;
    try {
      events = JSON.parse(rawBody.toString("utf8"));
    } catch {
      throw new BadRequestException("Invalid JSON.");
    }
    return this.webhookService.handleEvents(events);
  }
}
