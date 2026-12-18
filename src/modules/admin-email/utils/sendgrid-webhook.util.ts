import { createPublicKey, KeyObject, verify } from "crypto";
import { Types } from "mongoose";
import {
  ADMIN_EMAIL_SOURCE,
  AdminEmailDeliveryStatusEnum,
  DELIVERY_STATUS_RANK,
} from "../../../common/constants/admin-email.constant";

export const SENDGRID_SIGNATURE_HEADER =
  "x-twilio-email-event-webhook-signature";
export const SENDGRID_TIMESTAMP_HEADER =
  "x-twilio-email-event-webhook-timestamp";

/**
 * Builds the key from the "Verification Key" shown in SendGrid's Signed Event
 * Webhook settings (base64 DER, SPKI). Also accepts a full PEM block.
 */
export function parseSendgridVerificationKey(key: string): KeyObject {
  const trimmed = key.trim();
  if (trimmed.startsWith("-----BEGIN")) {
    return createPublicKey(trimmed);
  }
  return createPublicKey({
    key: Buffer.from(trimmed, "base64"),
    format: "der",
    type: "spki",
  });
}

/**
 * SendGrid signs timestamp + raw request body with ECDSA (SHA-256); the
 * signature header is base64 DER. The raw bytes must be used: a re-serialized
 * JSON body will not verify.
 */
export function verifySendgridSignature(
  publicKey: KeyObject,
  rawBody: Buffer,
  signature: string | undefined,
  timestamp: string | undefined,
): boolean {
  if (!signature || !timestamp || !rawBody) return false;
  try {
    const payload = Buffer.concat([Buffer.from(timestamp, "utf8"), rawBody]);
    return verify(
      "sha256",
      payload,
      publicKey,
      Buffer.from(signature, "base64"),
    );
  } catch {
    return false;
  }
}

/** The fields of a SendGrid event this feature reads. Custom args are top-level. */
export interface SendgridEvent {
  event?: string;
  email?: string;
  timestamp?: number;
  sg_event_id?: string;
  sg_message_id?: string;
  type?: string;
  reason?: string;
  response?: string;
  status?: string;
  bounce_classification?: string;
  sg_machine_open?: boolean;
  url?: string;
  qc_source?: string;
  qc_campaign_id?: string;
  qc_recipient_id?: string;
}

export interface ParsedAdminEmailEvent {
  sg_event_id: string;
  event: string;
  email: string;
  occurred_at: Date;
  campaign_id: Types.ObjectId;
  recipient_id: Types.ObjectId;
  sg_message_id?: string;
  type?: string;
  reason?: string;
  bounce_classification?: string;
  sg_machine_open?: boolean;
  url?: string;
}

/**
 * The events the admin email feature uses. Others SendGrid can post
 * (processed, unsubscribe, group_unsubscribe, group_resubscribe, account
 * status changes)
 * are ignored: the webhook still answers 200, so SendGrid does not retry.
 */
const TRACKED_EVENTS = new Set([
  // Deliverability
  "delivered",
  "deferred",
  "bounce",
  "dropped",
  // Engagement
  "open",
  "click",
  "spamreport",
]);

const truncate = (value: unknown, max: number): string | undefined =>
  typeof value === "string" && value.length > 0
    ? value.slice(0, max)
    : undefined;

/**
 * Returns null for events that are not ours (other emails sent through the
 * same SendGrid account), malformed, or of a type we don't track.
 */
export function parseAdminEmailEvent(
  raw: SendgridEvent,
): ParsedAdminEmailEvent | null {
  if (!raw || typeof raw !== "object") return null;
  if (raw.qc_source !== ADMIN_EMAIL_SOURCE) return null;
  if (!raw.event || !TRACKED_EVENTS.has(raw.event)) return null;
  if (typeof raw.sg_event_id !== "string" || raw.sg_event_id.length === 0)
    return null;
  if (typeof raw.email !== "string" || raw.email.length === 0) return null;
  if (
    !Types.ObjectId.isValid(raw.qc_campaign_id ?? "") ||
    !Types.ObjectId.isValid(raw.qc_recipient_id ?? "")
  )
    return null;

  const seconds = Number(raw.timestamp);
  const occurred_at =
    Number.isFinite(seconds) && seconds > 0
      ? new Date(seconds * 1000)
      : new Date();

  return {
    sg_event_id: raw.sg_event_id.slice(0, 200),
    event: raw.event,
    email: raw.email.trim().toLowerCase().slice(0, 320),
    occurred_at,
    campaign_id: new Types.ObjectId(raw.qc_campaign_id),
    recipient_id: new Types.ObjectId(raw.qc_recipient_id),
    sg_message_id: truncate(raw.sg_message_id, 200),
    type: truncate(raw.type, 50),
    reason: truncate(raw.reason ?? raw.response, 1000),
    bounce_classification: truncate(raw.bounce_classification, 100),
    sg_machine_open:
      typeof raw.sg_machine_open === "boolean"
        ? raw.sg_machine_open
        : undefined,
    url: truncate(raw.url, 2000),
  };
}

export interface RecipientUpdateOp {
  updateOne: {
    filter: Record<string, any>;
    update: Record<string, any>;
  };
}

/** Statuses a recipient may move up from to reach `target`. */
function lowerStatuses(
  target: AdminEmailDeliveryStatusEnum,
): AdminEmailDeliveryStatusEnum[] {
  const rank = DELIVERY_STATUS_RANK[target];
  return (
    Object.keys(DELIVERY_STATUS_RANK) as AdminEmailDeliveryStatusEnum[]
  ).filter((status) => DELIVERY_STATUS_RANK[status] < rank);
}

/**
 * Turns one event into recipient updates. Status changes are conditional, so
 * a late "deferred" can't overwrite "delivered" and nothing overwrites a
 * bounce. The filter also matches campaign and email, so an event can only
 * touch the recipient it was sent to.
 */
export function buildRecipientUpdates(
  evt: ParsedAdminEmailEvent,
): RecipientUpdateOp[] {
  const base = {
    _id: evt.recipient_id,
    campaign_id: evt.campaign_id,
    email: evt.email,
  };
  const ops: RecipientUpdateOp[] = [];

  const always: Record<string, any> = { $max: { last_event_at: evt.occurred_at } };
  ops.push({ updateOne: { filter: base, update: always } });

  if (evt.sg_message_id) {
    ops.push({
      updateOne: {
        filter: { ...base, sg_message_id: { $exists: false } },
        update: { $set: { sg_message_id: evt.sg_message_id } },
      },
    });
  }

  const moveTo = (
    status: AdminEmailDeliveryStatusEnum,
    extraSet: Record<string, any> = {},
  ) => {
    ops.push({
      updateOne: {
        filter: { ...base, delivery_status: { $in: lowerStatuses(status) } },
        update: { $set: { delivery_status: status, ...extraSet } },
      },
    });
  };

  // A click or spam report can only come from someone who got the
  // email, so it proves delivery even if "delivered" hasn't arrived yet.
  const markDelivered = () =>
    moveTo(AdminEmailDeliveryStatusEnum.DELIVERED, {
      delivered_at: evt.occurred_at,
    });

  switch (evt.event) {
    case "deferred":
      moveTo(AdminEmailDeliveryStatusEnum.DEFERRED, {
        delivery_reason: evt.reason,
      });
      break;

    case "delivered":
      moveTo(AdminEmailDeliveryStatusEnum.DELIVERED, {
        delivered_at: evt.occurred_at,
        delivery_reason: null,
      });
      break;

    case "bounce": {
      const status =
        evt.type === "blocked"
          ? AdminEmailDeliveryStatusEnum.BLOCKED
          : AdminEmailDeliveryStatusEnum.BOUNCED;
      moveTo(status, {
        bounced_at: evt.occurred_at,
        delivery_reason: evt.reason,
        bounce_classification: evt.bounce_classification,
      });
      break;
    }

    case "dropped":
      moveTo(AdminEmailDeliveryStatusEnum.DROPPED, {
        delivery_reason: evt.reason,
      });
      break;

    case "open": {
      const inc: Record<string, number> = { open_count: 1 };
      if (evt.sg_machine_open) inc.machine_open_count = 1;
      ops.push({
        updateOne: {
          filter: base,
          update: {
            $set: { opened: true },
            $inc: inc,
            $min: { first_opened_at: evt.occurred_at },
            $max: { last_opened_at: evt.occurred_at },
          },
        },
      });
      // An open proves delivery even if "delivered" hasn't arrived yet.
      markDelivered();
      break;
    }

    case "click":
      ops.push({
        updateOne: {
          filter: base,
          update: {
            $inc: { click_count: 1 },
            $max: { last_clicked_at: evt.occurred_at },
          },
        },
      });
      markDelivered();
      break;

    case "spamreport":
      ops.push({
        updateOne: { filter: base, update: { $set: { spam_reported: true } } },
      });
      markDelivered();
      break;
  }

  return ops;
}
