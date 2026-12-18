import { InjectQueue } from "@nestjs/bull";
import {
  BadRequestException,
  Injectable,
  InternalServerErrorException,
  Logger,
  NotFoundException,
} from "@nestjs/common";
import { ConfigService } from "@nestjs/config";
import { InjectModel } from "@nestjs/mongoose";
import { Queue } from "bull";
import { randomUUID } from "crypto";
import { Model, Types } from "mongoose";
import {
  ADMIN_EMAIL_ATTACHMENT_PREFIX,
  ADMIN_EMAIL_IMAGE_PREFIX,
  ADMIN_EMAIL_LIMITS,
  ADMIN_EMAIL_QUEUE,
  ADMIN_EMAIL_SEND_JOB,
  AdminEmailCampaignStatusEnum,
  AdminEmailDeliveryStatusEnum,
  AdminEmailRecipientFilterEnum,
  AdminEmailSendStatusEnum,
} from "../../../common/constants/admin-email.constant";
import { JWTUserPayload } from "../../../common/types/jwt.types";
import {
  AdminEmailAttachment,
  AdminEmailCampaign,
} from "../../../database/schemas/admin-email-campaign.schema";
import { AdminEmailRecipient } from "../../../database/schemas/admin-email-recipient.schema";
import { UploadService } from "../../upload/upload.service";
import {
  AdminEmailAudienceDto,
  AdminEmailAudienceListDto,
  CreateAdminEmailCampaignDto,
  ListAdminEmailCampaignsQueryDto,
  ListAdminEmailRecipientsQueryDto,
} from "../dto/admin-email.dto";
import {
  getAttachmentExtension,
  UploadedEmailFile,
  validateEmailAttachments,
  validateEmailInlineImage,
} from "../utils/email-attachment.util";
import { hasVisibleContent, sanitizeEmailHtml } from "../utils/email-html.util";
import { AdminEmailAudienceService } from "./admin-email-audience.service";

export interface AdminEmailSendJobData {
  campaignId: string;
  recipientId: string;
}

export interface AdminEmailStats {
  total_recipients: number;
  queued: number;
  sent: number;
  failed: number;
  delivered: number;
  deferred: number;
  bounced: number;
  dropped: number;
  pending_delivery: number;
  opened: number;
  not_opened: number;
  clicked: number;
  spam_reports: number;
  delivery_rate: number;
  open_rate: number;
  bounce_rate: number;
}

const D = AdminEmailDeliveryStatusEnum;
const S = AdminEmailSendStatusEnum;

const countIf = (condition: Record<string, any>) => ({
  $sum: { $cond: [condition, 1, 0] },
});

/** Shared $group body: one pass over recipients gives every counter. */
const STATS_GROUP = {
  total_recipients: { $sum: 1 },
  queued: countIf({ $eq: ["$send_status", S.QUEUED] }),
  sent: countIf({ $eq: ["$send_status", S.SENT] }),
  failed: countIf({ $eq: ["$send_status", S.FAILED] }),
  delivered: countIf({ $eq: ["$delivery_status", D.DELIVERED] }),
  deferred: countIf({ $eq: ["$delivery_status", D.DEFERRED] }),
  bounced: countIf({ $in: ["$delivery_status", [D.BOUNCED, D.BLOCKED]] }),
  dropped: countIf({ $eq: ["$delivery_status", D.DROPPED] }),
  opened: countIf({ $eq: ["$opened", true] }),
  not_opened: countIf({
    $and: [
      { $eq: ["$delivery_status", D.DELIVERED] },
      { $ne: ["$opened", true] },
    ],
  }),
  clicked: countIf({ $gt: ["$click_count", 0] }),
  spam_reports: countIf({ $eq: ["$spam_reported", true] }),
};

const percent = (part: number, whole: number) =>
  whole > 0 ? Math.round((part / whole) * 1000) / 10 : 0;

function finishStats(raw: Partial<AdminEmailStats> | undefined): AdminEmailStats {
  const n = (k: keyof AdminEmailStats) => Number(raw?.[k] ?? 0);
  const sent = n("sent");
  const delivered = n("delivered");
  const bounced = n("bounced");
  const settled = delivered + bounced + n("dropped") + n("deferred");
  return {
    total_recipients: n("total_recipients"),
    queued: n("queued"),
    sent,
    failed: n("failed"),
    delivered,
    deferred: n("deferred"),
    bounced,
    dropped: n("dropped"),
    // Accepted by SendGrid, no delivery result yet.
    pending_delivery: Math.max(0, sent - settled),
    opened: n("opened"),
    not_opened: n("not_opened"),
    clicked: n("clicked"),
    spam_reports: n("spam_reports"),
    delivery_rate: percent(delivered, sent),
    open_rate: percent(n("opened"), delivered),
    bounce_rate: percent(bounced, sent),
  };
}

const escapeRegex = (value: string) =>
  value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

@Injectable()
export class AdminEmailService {
  private readonly logger = new Logger(AdminEmailService.name);

  constructor(
    @InjectModel(AdminEmailCampaign.name)
    private readonly campaignModel: Model<AdminEmailCampaign>,
    @InjectModel(AdminEmailRecipient.name)
    private readonly recipientModel: Model<AdminEmailRecipient>,
    @InjectQueue(ADMIN_EMAIL_QUEUE) private readonly queue: Queue,
    private readonly audienceService: AdminEmailAudienceService,
    private readonly uploadService: UploadService,
    private readonly configService: ConfigService,
  ) {}

  private get maxRecipients(): number {
    const configured = Number(
      this.configService.get<string>("ADMIN_EMAIL_MAX_RECIPIENTS"),
    );
    return Number.isInteger(configured) && configured > 0
      ? configured
      : ADMIN_EMAIL_LIMITS.DEFAULT_MAX_RECIPIENTS;
  }

  /** Settings the composer needs before it renders. */
  getComposerConfig() {
    return {
      max_recipients: this.maxRecipients,
      custom_recipients_enabled: this.audienceService.customRecipientsEnabled,
      max_custom_recipients: ADMIN_EMAIL_LIMITS.MAX_CUSTOM_RECIPIENTS,
    };
  }

  async previewAudience(dto: AdminEmailAudienceDto) {
    const { recipients, requested, skipped } =
      await this.audienceService.resolve(
        dto.audience,
        dto.vendor_ids,
        dto.custom_emails,
      );
    return {
      audience: dto.audience,
      total_recipients: recipients.length,
      requested,
      skipped,
      max_recipients: this.maxRecipients,
    };
  }

  /**
   * The people an audience would be sent to, one page at a time. Uses the
   * same resolution as sending, so the list matches exactly who gets it.
   */
  async previewAudienceList(dto: AdminEmailAudienceListDto) {
    const { recipients } = await this.audienceService.resolve(
      dto.audience,
      dto.vendor_ids,
      dto.custom_emails,
    );

    const term = dto.search?.trim().toLowerCase();
    const matching = term
      ? recipients.filter((r) =>
          [r.email, r.name, r.business_name].some((v) =>
            v?.toLowerCase().includes(term),
          ),
        )
      : recipients;

    const page = dto.page ?? 1;
    const limit = dto.limit ?? 20;
    const start = (page - 1) * limit;

    return {
      total_recipients: recipients.length,
      recipients: matching.slice(start, start + limit).map((r) => ({
        email: r.email,
        name: r.name || undefined,
        business_name: r.business_name || undefined,
      })),
      pagination: {
        page,
        limit,
        total: matching.length,
        pages: Math.ceil(matching.length / limit),
      },
    };
  }

  async createCampaign(
    dto: CreateAdminEmailCampaignDto,
    files: UploadedEmailFile[] | undefined,
    admin: JWTUserPayload,
  ) {
    const html = sanitizeEmailHtml(dto.html_body);
    if (!hasVisibleContent(html)) {
      throw new BadRequestException("Email content is empty.");
    }

    const attachments = validateEmailAttachments(files);

    const { recipients } = await this.audienceService.resolve(
      dto.audience,
      dto.vendor_ids,
      dto.custom_emails,
    );
    if (recipients.length === 0) {
      throw new BadRequestException(
        "No vendors with a valid email match this audience.",
      );
    }
    if (recipients.length > this.maxRecipients) {
      throw new BadRequestException(
        `This audience has ${recipients.length} recipients; the limit is ${this.maxRecipients} per email.`,
      );
    }

    const campaignId = new Types.ObjectId();

    const storedAttachments: Partial<AdminEmailAttachment>[] = [];
    try {
      for (const file of attachments) {
        const ext = getAttachmentExtension(file.file_name);
        const storage_key = `${ADMIN_EMAIL_ATTACHMENT_PREFIX}/${campaignId.toString()}/${randomUUID()}${ext ? `.${ext}` : ""}`;
        await this.uploadService.storePrivateFile(
          storage_key,
          file.buffer,
          file.mime_type,
        );
        storedAttachments.push({
          _id: new Types.ObjectId(),
          file_name: file.file_name,
          mime_type: file.mime_type,
          size: file.size,
          storage_key,
        });
      }
    } catch (error) {
      this.logger.error(
        `Failed to store attachments for campaign ${campaignId}: ${error?.message}`,
      );
      throw new InternalServerErrorException(
        "Could not store the attachments. Please try again.",
      );
    }

    const campaign = await this.campaignModel.create({
      _id: campaignId,
      subject: dto.subject,
      html_body: html,
      audience: dto.audience,
      attachments: storedAttachments,
      status: AdminEmailCampaignStatusEnum.QUEUED,
      total_recipients: recipients.length,
      created_by: new Types.ObjectId(admin._id),
      created_by_email: admin.email ?? undefined,
    });

    const recipientDocs = recipients.map((r) => ({
      _id: new Types.ObjectId(),
      campaign_id: campaignId,
      user_id: r.user_id,
      vendor_id: r.vendor_id,
      email: r.email,
      name: r.name,
      business_name: r.business_name,
    }));
    try {
      await this.recipientModel.insertMany(recipientDocs, { ordered: true });
    } catch (error) {
      this.logger.error(
        `Failed to save recipients for campaign ${campaignId}: ${error?.message}`,
      );
      await this.recipientModel.deleteMany({ campaign_id: campaignId });
      await this.campaignModel.updateOne(
        { _id: campaignId },
        {
          $set: {
            status: AdminEmailCampaignStatusEnum.FAILED,
            error_message: "Could not save the recipient list.",
          },
        },
      );
      throw new InternalServerErrorException(
        "Could not save the recipient list. Nothing was sent.",
      );
    }

    try {
      const CHUNK = 500;
      for (let i = 0; i < recipientDocs.length; i += CHUNK) {
        await this.queue.addBulk(
          recipientDocs.slice(i, i + CHUNK).map((r) => ({
            name: ADMIN_EMAIL_SEND_JOB,
            data: {
              campaignId: campaignId.toString(),
              recipientId: r._id.toString(),
            } as AdminEmailSendJobData,
            opts: {
              // Same recipient can't be queued twice.
              jobId: `admin-email-${r._id.toString()}`,
              attempts: ADMIN_EMAIL_LIMITS.SEND_ATTEMPTS,
              backoff: { type: "exponential", delay: 10_000 },
              removeOnComplete: true,
            },
          })),
        );
      }
    } catch (error) {
      this.logger.error(
        `Failed to queue campaign ${campaignId}: ${error?.message}`,
        error?.stack,
      );
      // Jobs already queued still run; the rest are marked failed.
      await this.recipientModel.updateMany(
        { campaign_id: campaignId, send_status: S.QUEUED },
        {
          $set: {
            send_status: S.FAILED,
            send_error: "Could not be queued for sending",
          },
        },
      );
      await this.campaignModel.updateOne(
        { _id: campaignId },
        {
          $set: {
            status: AdminEmailCampaignStatusEnum.FAILED,
            error_message: "Could not queue the email for sending.",
          },
        },
      );
      throw new InternalServerErrorException(
        "The email was saved but could not be queued for sending. Please try again.",
      );
    }

    this.logger.log(
      `Admin email campaign ${campaignId} queued for ${recipientDocs.length} recipients by ${admin.email}`,
    );

    return {
      message: `Email queued for ${recipientDocs.length} recipient(s).`,
      campaign: this.serializeCampaign(campaign.toObject()),
    };
  }

  async listCampaigns(query: ListAdminEmailCampaignsQueryDto) {
    const page = query.page ?? 1;
    const limit = query.limit ?? 10;
    const filter: Record<string, any> = {};
    if (query.search?.trim()) {
      filter.subject = {
        $regex: escapeRegex(query.search.trim()),
        $options: "i",
      };
    }

    const [campaigns, total] = await Promise.all([
      this.campaignModel
        .find(filter)
        .select("-html_body")
        .sort({ created_at: -1 })
        .skip((page - 1) * limit)
        .limit(limit)
        .lean()
        .exec(),
      this.campaignModel.countDocuments(filter).exec(),
    ]);

    const ids = campaigns.map((c) => c._id);
    const statsRows = ids.length
      ? await this.recipientModel
          .aggregate([
            { $match: { campaign_id: { $in: ids } } },
            { $group: { _id: "$campaign_id", ...STATS_GROUP } },
          ])
          .exec()
      : [];
    const statsById = new Map(statsRows.map((row) => [String(row._id), row]));

    return {
      campaigns: campaigns.map((c) => ({
        ...this.serializeCampaign(c),
        stats: finishStats(statsById.get(String(c._id))),
      })),
      pagination: {
        page,
        limit,
        total,
        pages: Math.ceil(total / limit),
      },
    };
  }

  async getOverallStats() {
    const [row] = await this.recipientModel
      .aggregate([{ $group: { _id: null, ...STATS_GROUP } }])
      .exec();
    const total_campaigns = await this.campaignModel.countDocuments().exec();
    return { total_campaigns, ...finishStats(row) };
  }

  async getCampaign(id: string) {
    const campaignId = this.toObjectId(id);
    const campaign = await this.campaignModel.findById(campaignId).lean().exec();
    if (!campaign) throw new NotFoundException("Email campaign not found.");

    const [row] = await this.recipientModel
      .aggregate([
        { $match: { campaign_id: campaignId } },
        { $group: { _id: null, ...STATS_GROUP } },
      ])
      .exec();

    return {
      ...this.serializeCampaign(campaign),
      html_body: campaign.html_body,
      stats: finishStats(row),
    };
  }

  async listRecipients(id: string, query: ListAdminEmailRecipientsQueryDto) {
    const campaignId = this.toObjectId(id);
    const exists = await this.campaignModel.exists({ _id: campaignId });
    if (!exists) throw new NotFoundException("Email campaign not found.");

    const page = query.page ?? 1;
    const limit = query.limit ?? 10;
    const filter: Record<string, any> = { campaign_id: campaignId };

    switch (query.status) {
      case AdminEmailRecipientFilterEnum.QUEUED:
        filter.send_status = S.QUEUED;
        break;
      case AdminEmailRecipientFilterEnum.SENT:
        filter.send_status = S.SENT;
        break;
      case AdminEmailRecipientFilterEnum.FAILED:
        filter.send_status = S.FAILED;
        break;
      case AdminEmailRecipientFilterEnum.DELIVERED:
        filter.delivery_status = D.DELIVERED;
        break;
      case AdminEmailRecipientFilterEnum.DEFERRED:
        filter.delivery_status = D.DEFERRED;
        break;
      case AdminEmailRecipientFilterEnum.BOUNCED:
        filter.delivery_status = { $in: [D.BOUNCED, D.BLOCKED] };
        break;
      case AdminEmailRecipientFilterEnum.DROPPED:
        filter.delivery_status = D.DROPPED;
        break;
      case AdminEmailRecipientFilterEnum.OPENED:
        filter.opened = true;
        break;
      case AdminEmailRecipientFilterEnum.NOT_OPENED:
        filter.delivery_status = D.DELIVERED;
        filter.opened = { $ne: true };
        break;
      case AdminEmailRecipientFilterEnum.CLICKED:
        filter.click_count = { $gt: 0 };
        break;
      case AdminEmailRecipientFilterEnum.SPAM_REPORTED:
        filter.spam_reported = true;
        break;
    }

    if (query.search?.trim()) {
      const regex = { $regex: escapeRegex(query.search.trim()), $options: "i" };
      filter.$or = [{ email: regex }, { name: regex }, { business_name: regex }];
    }

    const [recipients, total] = await Promise.all([
      this.recipientModel
        .find(filter)
        .select("-__v")
        .sort({ email: 1 })
        .skip((page - 1) * limit)
        .limit(limit)
        .lean()
        .exec(),
      this.recipientModel.countDocuments(filter).exec(),
    ]);

    return {
      recipients,
      pagination: { page, limit, total, pages: Math.ceil(total / limit) },
    };
  }

  /**
   * Stores an image for the message body and returns its public URL. Mail
   * apps load body images by URL, so it must be public; the name is random.
   */
  async uploadInlineImage(
    file: UploadedEmailFile | undefined,
    user: JWTUserPayload,
  ): Promise<{ url: string }> {
    const image = validateEmailInlineImage(file);
    const month = new Date().toISOString().slice(0, 7); // YYYY-MM
    const key = `${ADMIN_EMAIL_IMAGE_PREFIX}/${month}/${randomUUID()}.${image.ext}`;
    try {
      const url = await this.uploadService.storePublicFile(
        key,
        image.buffer,
        image.mime_type,
      );
      this.logger.log(`Email image uploaded by ${user?._id ?? "unknown"}: ${key}`);
      return { url };
    } catch (error) {
      this.logger.error(`Email image upload failed (${key})`, error?.stack);
      throw new InternalServerErrorException(
        "Could not upload the image. Please try again.",
      );
    }
  }

  async getAttachment(id: string, attachmentId: string) {
    const campaignId = this.toObjectId(id);
    const attId = this.toObjectId(attachmentId);
    const campaign = await this.campaignModel
      .findById(campaignId)
      .select("attachments")
      .lean()
      .exec();
    const attachment = campaign?.attachments?.find((a) =>
      new Types.ObjectId(a._id).equals(attId),
    );
    if (!attachment) throw new NotFoundException("Attachment not found.");

    const buffer = await this.uploadService.readPrivateFile(
      attachment.storage_key,
    );
    return {
      buffer,
      file_name: attachment.file_name,
      mime_type: attachment.mime_type,
    };
  }

  private toObjectId(id: string): Types.ObjectId {
    if (!Types.ObjectId.isValid(id)) {
      throw new BadRequestException("Invalid ID.");
    }
    return new Types.ObjectId(id);
  }

  /** Never exposes storage keys. */
  private serializeCampaign(campaign: Record<string, any>) {
    return {
      _id: campaign._id,
      subject: campaign.subject,
      audience: campaign.audience,
      status: campaign.status,
      total_recipients: campaign.total_recipients,
      created_by: campaign.created_by,
      created_by_email: campaign.created_by_email,
      started_at: campaign.started_at,
      completed_at: campaign.completed_at,
      error_message: campaign.error_message,
      created_at: campaign.created_at,
      updated_at: campaign.updated_at,
      attachments: (campaign.attachments ?? []).map((a) => ({
        _id: a._id,
        file_name: a.file_name,
        mime_type: a.mime_type,
        size: a.size,
      })),
    };
  }
}
