/**
 * Admin email campaigns (bulk email from the admin panel to vendors).
 * Sending reuses the existing SendGrid SMTP transport (MailerService);
 * tracking comes from the SendGrid Event Webhook.
 */

export const ADMIN_EMAIL_QUEUE = "admin-email-queue";
export const ADMIN_EMAIL_SEND_JOB = "send-recipient";

/** Value of the `qc_source` unique arg; the webhook ignores events without it. */
export const ADMIN_EMAIL_SOURCE = "admin_email";
export const ADMIN_EMAIL_SENDGRID_CATEGORY = "admin-email";

export const ADMIN_EMAIL_TEMPLATE = "./admin-broadcast";

/** Attachments are stored privately under this key prefix. */
export const ADMIN_EMAIL_ATTACHMENT_PREFIX = "admin-email-attachments";

/**
 * Images placed inside the message body. These are public (recipients' mail
 * apps load them by URL), under random, unguessable names.
 */
export const ADMIN_EMAIL_IMAGE_PREFIX = "admin-email-images";

export const ADMIN_EMAIL_LIMITS = {
  SUBJECT_MAX_LENGTH: 200,
  /** Raw HTML from the editor, before sanitizing. */
  HTML_MAX_LENGTH: 500_000,
  MAX_ATTACHMENTS: 2,
  MAX_ATTACHMENT_BYTES: 10 * 1024 * 1024,
  /** All attachments together (SendGrid's own cap is 30 MB after base64). */
  MAX_TOTAL_ATTACHMENT_BYTES: 10 * 1024 * 1024,
  DEFAULT_MAX_RECIPIENTS: 10_000,
  SEND_ATTEMPTS: 5,
  MAX_WEBHOOK_EVENTS_PER_REQUEST: 10_000,
  // Most typed-in addresses one email may go to (CUSTOM_EMAILS audience).
  MAX_CUSTOM_RECIPIENTS: 50,
  /** One image inserted into the message body. */
  MAX_INLINE_IMAGE_BYTES: 5 * 1024 * 1024,
} as const;

export enum AdminEmailAudienceEnum {
  ALL_VENDORS = "ALL_VENDORS",
  VERIFIED_VENDORS = "VERIFIED_VENDORS",
  PENDING_VENDORS = "PENDING_VENDORS",
  SELECTED_VENDORS = "SELECTED_VENDORS",
  /**
   * Any email addresses typed by the admin (at most MAX_CUSTOM_RECIPIENTS).
   * On unless ADMIN_EMAIL_ALLOW_CUSTOM_RECIPIENTS=false.
   */
  CUSTOM_EMAILS = "CUSTOM_EMAILS",
}

export enum AdminEmailCampaignStatusEnum {
  QUEUED = "QUEUED",
  SENDING = "SENDING",
  COMPLETED = "COMPLETED",
  PARTIALLY_FAILED = "PARTIALLY_FAILED",
  FAILED = "FAILED",
}

/** Whether SendGrid accepted the message from us. */
export enum AdminEmailSendStatusEnum {
  QUEUED = "QUEUED",
  SENT = "SENT",
  FAILED = "FAILED",
}

/** What SendGrid reported back through the Event Webhook. */
export enum AdminEmailDeliveryStatusEnum {
  PENDING = "PENDING",
  /** No longer set (the "processed" event is ignored); kept for older rows. */
  PROCESSED = "PROCESSED",
  DEFERRED = "DEFERRED",
  DELIVERED = "DELIVERED",
  BOUNCED = "BOUNCED",
  BLOCKED = "BLOCKED",
  DROPPED = "DROPPED",
}

/**
 * Events can arrive out of order; a status only moves to a higher rank.
 * Bounce/block/drop are final.
 */
export const DELIVERY_STATUS_RANK: Record<AdminEmailDeliveryStatusEnum, number> =
  {
    [AdminEmailDeliveryStatusEnum.PENDING]: 0,
    [AdminEmailDeliveryStatusEnum.PROCESSED]: 1,
    [AdminEmailDeliveryStatusEnum.DEFERRED]: 2,
    [AdminEmailDeliveryStatusEnum.DELIVERED]: 3,
    [AdminEmailDeliveryStatusEnum.BOUNCED]: 4,
    [AdminEmailDeliveryStatusEnum.BLOCKED]: 4,
    [AdminEmailDeliveryStatusEnum.DROPPED]: 4,
  };

/** Filters for the campaign recipient list. */
export enum AdminEmailRecipientFilterEnum {
  QUEUED = "queued",
  SENT = "sent",
  FAILED = "failed",
  DELIVERED = "delivered",
  DEFERRED = "deferred",
  BOUNCED = "bounced",
  DROPPED = "dropped",
  OPENED = "opened",
  NOT_OPENED = "not_opened",
  CLICKED = "clicked",
  SPAM_REPORTED = "spam_reported",
}
