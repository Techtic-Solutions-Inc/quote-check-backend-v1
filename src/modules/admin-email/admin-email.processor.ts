import { MailerService } from "@nestjs-modules/mailer";
import { Process, Processor } from "@nestjs/bull";
import { Logger } from "@nestjs/common";
import { ConfigService } from "@nestjs/config";
import { InjectModel } from "@nestjs/mongoose";
import { Job } from "bull";
import { Model, Types } from "mongoose";
import {
  ADMIN_EMAIL_LIMITS,
  ADMIN_EMAIL_QUEUE,
  ADMIN_EMAIL_SEND_JOB,
  ADMIN_EMAIL_SENDGRID_CATEGORY,
  ADMIN_EMAIL_SOURCE,
  ADMIN_EMAIL_TEMPLATE,
  AdminEmailCampaignStatusEnum,
  AdminEmailSendStatusEnum,
} from "../../common/constants/admin-email.constant";
import { AdminEmailCampaign } from "../../database/schemas/admin-email-campaign.schema";
import { AdminEmailRecipient } from "../../database/schemas/admin-email-recipient.schema";
import { UploadService } from "../upload/upload.service";
import { AdminEmailSendJobData } from "./services/admin-email.service";
import { htmlToPlainText } from "./utils/email-html.util";

interface PreparedCampaign {
  subject: string;
  html: string;
  text: string;
  attachments: { filename: string; content: Buffer; contentType: string }[];
}

const CACHE_TTL_MS = 10 * 60 * 1000;
const CACHE_MAX_CAMPAIGNS = 3;

/** SMTP errors worth retrying: 4xx replies (rate limit, try later) and network failures. */
export function isRetryableSendError(error: any): boolean {
  const responseCode = Number(error?.responseCode);
  if (Number.isFinite(responseCode) && responseCode > 0) {
    return responseCode >= 400 && responseCode < 500;
  }
  // Bad address / bad message: retrying won't help.
  if (error?.code === "EENVELOPE" || error?.code === "EMESSAGE") return false;
  return true;
}

/**
 * Sends one campaign email per job through the existing SendGrid transport
 * (MailerService). The X-SMTPAPI header tells SendGrid to track opens and
 * clicks and to echo our IDs back on every webhook event.
 */
@Processor(ADMIN_EMAIL_QUEUE)
export class AdminEmailProcessor {
  private readonly logger = new Logger(AdminEmailProcessor.name);
  private readonly cache = new Map<
    string,
    { expiresAt: number; value: Promise<PreparedCampaign> }
  >();

  constructor(
    @InjectModel(AdminEmailCampaign.name)
    private readonly campaignModel: Model<AdminEmailCampaign>,
    @InjectModel(AdminEmailRecipient.name)
    private readonly recipientModel: Model<AdminEmailRecipient>,
    private readonly mailerService: MailerService,
    private readonly configService: ConfigService,
    private readonly uploadService: UploadService,
  ) {}

  @Process({ name: ADMIN_EMAIL_SEND_JOB, concurrency: 5 })
  async handleSend(job: Job<AdminEmailSendJobData>): Promise<void> {
    const { campaignId, recipientId } = job.data;

    const recipient = await this.recipientModel
      .findOne({
        _id: new Types.ObjectId(recipientId),
        campaign_id: new Types.ObjectId(campaignId),
      })
      .lean()
      .exec();

    // Already sent or given up on (e.g. the job was retried after success).
    if (!recipient || recipient.send_status !== AdminEmailSendStatusEnum.QUEUED) {
      return;
    }

    await this.campaignModel.updateOne(
      {
        _id: recipient.campaign_id,
        status: AdminEmailCampaignStatusEnum.QUEUED,
      },
      {
        $set: {
          status: AdminEmailCampaignStatusEnum.SENDING,
          started_at: new Date(),
        },
      },
    );

    await this.recipientModel.updateOne(
      { _id: recipient._id },
      { $inc: { send_attempts: 1 } },
    );

    try {
      const prepared = await this.getPreparedCampaign(campaignId);
      const smtpApi = {
        unique_args: {
          qc_source: ADMIN_EMAIL_SOURCE,
          qc_campaign_id: campaignId,
          qc_recipient_id: recipientId,
        },
        category: [ADMIN_EMAIL_SENDGRID_CATEGORY],
        // Opens and clicks are tracked per email, whatever the account
        // defaults are. Click tracking routes links in the HTML part through
        // SendGrid; the plain-text part keeps the original links.
        filters: {
          opentrack: { settings: { enable: 1 } },
          clicktrack: { settings: { enable: 1, enable_text: 0 } },
        },
      };

      const info = await this.mailerService.sendMail({
        to: recipient.name
          ? { name: recipient.name, address: recipient.email }
          : recipient.email,
        subject: prepared.subject,
        template: ADMIN_EMAIL_TEMPLATE,
        context: {
          subject: prepared.subject,
          bodyHtml: prepared.html,
          logoUrl:
            this.configService.get<string>("LOGO_URL") ||
            "https://quotecheckit.com/logos/vertical-logo.png",
          currentYear: new Date().getFullYear(),
        },
        text: prepared.text,
        attachments: prepared.attachments,
        // prepared: nodemailer would otherwise MIME-encode the long value,
        // and SendGrid would not read it. The JSON is ASCII and well under
        // the 998-character header line limit.
        headers: {
          "X-SMTPAPI": { prepared: true, value: JSON.stringify(smtpApi) },
        },
      });

      await this.recipientModel.updateOne(
        { _id: recipient._id, send_status: AdminEmailSendStatusEnum.QUEUED },
        {
          $set: {
            send_status: AdminEmailSendStatusEnum.SENT,
            sent_at: new Date(),
            smtp_message_id: info?.messageId,
          },
          $unset: { send_error: "" },
        },
      );
    } catch (error) {
      const attempts = job.opts.attempts ?? ADMIN_EMAIL_LIMITS.SEND_ATTEMPTS;
      const isLastAttempt = job.attemptsMade + 1 >= attempts;
      const retry = isRetryableSendError(error) && !isLastAttempt;
      const message = String(error?.response || error?.message || error).slice(
        0,
        500,
      );

      this.logger.warn(
        `Campaign ${campaignId}: send to recipient ${recipientId} failed (attempt ${job.attemptsMade + 1}/${attempts}${retry ? ", will retry" : ""}): ${message}`,
      );

      if (retry) {
        await this.recipientModel.updateOne(
          { _id: recipient._id },
          { $set: { send_error: message } },
        );
        throw error;
      }

      await this.recipientModel.updateOne(
        { _id: recipient._id, send_status: AdminEmailSendStatusEnum.QUEUED },
        {
          $set: {
            send_status: AdminEmailSendStatusEnum.FAILED,
            send_error: message,
          },
        },
      );
    }

    await this.finalizeCampaignIfDone(recipient.campaign_id);
  }

  private async finalizeCampaignIfDone(campaignId: Types.ObjectId) {
    const stillQueued = await this.recipientModel.exists({
      campaign_id: campaignId,
      send_status: AdminEmailSendStatusEnum.QUEUED,
    });
    if (stillQueued) return;

    const [sent, failed] = await Promise.all([
      this.recipientModel.countDocuments({
        campaign_id: campaignId,
        send_status: AdminEmailSendStatusEnum.SENT,
      }),
      this.recipientModel.countDocuments({
        campaign_id: campaignId,
        send_status: AdminEmailSendStatusEnum.FAILED,
      }),
    ]);

    const status =
      failed === 0
        ? AdminEmailCampaignStatusEnum.COMPLETED
        : sent === 0
          ? AdminEmailCampaignStatusEnum.FAILED
          : AdminEmailCampaignStatusEnum.PARTIALLY_FAILED;

    await this.campaignModel.updateOne(
      {
        _id: campaignId,
        status: {
          $in: [
            AdminEmailCampaignStatusEnum.QUEUED,
            AdminEmailCampaignStatusEnum.SENDING,
          ],
        },
      },
      { $set: { status, completed_at: new Date() } },
    );
    this.cache.delete(campaignId.toString());
  }

  /** Loads the campaign and its attachments once per campaign, not once per recipient. */
  private getPreparedCampaign(campaignId: string): Promise<PreparedCampaign> {
    const now = Date.now();
    const cached = this.cache.get(campaignId);
    if (cached && cached.expiresAt > now) return cached.value;

    const value = this.loadCampaign(campaignId);
    // Don't keep a failed load around.
    value.catch(() => this.cache.delete(campaignId));

    for (const [key, entry] of this.cache) {
      if (entry.expiresAt <= now) this.cache.delete(key);
    }
    while (this.cache.size >= CACHE_MAX_CAMPAIGNS) {
      this.cache.delete(this.cache.keys().next().value);
    }
    this.cache.set(campaignId, { expiresAt: now + CACHE_TTL_MS, value });
    return value;
  }

  private async loadCampaign(campaignId: string): Promise<PreparedCampaign> {
    const campaign = await this.campaignModel
      .findById(new Types.ObjectId(campaignId))
      .lean()
      .exec();
    if (!campaign) {
      throw new Error(`Campaign ${campaignId} not found`);
    }

    const attachments = await Promise.all(
      (campaign.attachments ?? []).map(async (a) => ({
        filename: a.file_name,
        content: await this.uploadService.readPrivateFile(a.storage_key),
        contentType: a.mime_type,
      })),
    );

    return {
      subject: campaign.subject,
      html: campaign.html_body,
      text: htmlToPlainText(campaign.html_body),
      attachments,
    };
  }
}
