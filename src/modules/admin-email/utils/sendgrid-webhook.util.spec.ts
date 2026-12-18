import { generateKeyPairSync, sign } from "crypto";
import { Types } from "mongoose";
import {
  AdminEmailDeliveryStatusEnum,
  ADMIN_EMAIL_SOURCE,
} from "../../../common/constants/admin-email.constant";
import {
  buildRecipientUpdates,
  parseAdminEmailEvent,
  parseSendgridVerificationKey,
  verifySendgridSignature,
} from "./sendgrid-webhook.util";

describe("SendGrid signature verification", () => {
  const { publicKey, privateKey } = generateKeyPairSync("ec", {
    namedCurve: "prime256v1",
  });
  // Same format as SendGrid's "Verification Key": base64 DER SPKI.
  const verificationKey = publicKey
    .export({ format: "der", type: "spki" })
    .toString("base64");
  const key = parseSendgridVerificationKey(verificationKey);

  const body = Buffer.from('[{"event":"delivered","email":"a@b.com"}]');
  const timestamp = "1733560000";
  const signature = sign(
    "sha256",
    Buffer.concat([Buffer.from(timestamp), body]),
    privateKey,
  ).toString("base64");

  it("accepts a correctly signed request", () => {
    expect(verifySendgridSignature(key, body, signature, timestamp)).toBe(true);
  });

  it("accepts the key as PEM too", () => {
    const pem = publicKey.export({ format: "pem", type: "spki" }).toString();
    expect(
      verifySendgridSignature(parseSendgridVerificationKey(pem), body, signature, timestamp),
    ).toBe(true);
  });

  it("rejects a tampered body, timestamp or signature", () => {
    const tampered = Buffer.from(body.toString().replace("delivered", "open"));
    expect(verifySendgridSignature(key, tampered, signature, timestamp)).toBe(false);
    expect(verifySendgridSignature(key, body, signature, "1733560001")).toBe(false);
    expect(verifySendgridSignature(key, body, "AAAA", timestamp)).toBe(false);
  });

  it("rejects missing headers or body", () => {
    expect(verifySendgridSignature(key, body, undefined, timestamp)).toBe(false);
    expect(verifySendgridSignature(key, body, signature, undefined)).toBe(false);
    expect(verifySendgridSignature(key, undefined as any, signature, timestamp)).toBe(false);
  });
});

describe("parseAdminEmailEvent", () => {
  const campaignId = new Types.ObjectId().toString();
  const recipientId = new Types.ObjectId().toString();
  const base = {
    event: "delivered",
    email: "Vendor@Example.com",
    timestamp: 1733560000,
    sg_event_id: "evt-1",
    sg_message_id: "msg-1",
    qc_source: ADMIN_EMAIL_SOURCE,
    qc_campaign_id: campaignId,
    qc_recipient_id: recipientId,
  };

  it("parses our events", () => {
    const evt = parseAdminEmailEvent(base)!;
    expect(evt.email).toBe("vendor@example.com");
    expect(evt.occurred_at.toISOString()).toBe(new Date(1733560000 * 1000).toISOString());
    expect(evt.campaign_id.toString()).toBe(campaignId);
    expect(evt.recipient_id.toString()).toBe(recipientId);
  });

  it("parses every event the feature uses", () => {
    for (const event of [
      "delivered",
      "deferred",
      "bounce",
      "dropped",
      "open",
      "click",
      "spamreport",
    ]) {
      expect(parseAdminEmailEvent({ ...base, event })?.event).toBe(event);
    }
  });

  it("ignores other emails, unknown events and malformed IDs", () => {
    expect(parseAdminEmailEvent({ ...base, qc_source: undefined })).toBeNull();
    for (const event of [
      "processed",
      "unsubscribe",
      "group_unsubscribe",
      "group_resubscribe",
      "account_status_change",
    ]) {
      expect(parseAdminEmailEvent({ ...base, event })).toBeNull();
    }
    expect(parseAdminEmailEvent({ ...base, qc_campaign_id: "nope" })).toBeNull();
    expect(parseAdminEmailEvent({ ...base, sg_event_id: undefined })).toBeNull();
    expect(parseAdminEmailEvent(null as any)).toBeNull();
  });
});

describe("buildRecipientUpdates", () => {
  const evt = (event: string, extra: Record<string, any> = {}) =>
    parseAdminEmailEvent({
      event,
      email: "v@example.com",
      timestamp: 1733560000,
      sg_event_id: `evt-${event}`,
      qc_source: ADMIN_EMAIL_SOURCE,
      qc_campaign_id: new Types.ObjectId().toString(),
      qc_recipient_id: new Types.ObjectId().toString(),
      ...extra,
    })!;

  const statusOp = (ops: ReturnType<typeof buildRecipientUpdates>) =>
    ops.find((op) => op.updateOne.update.$set?.delivery_status);

  it("only lets delivered replace lower statuses", () => {
    const op = statusOp(buildRecipientUpdates(evt("delivered")))!;
    expect(op.updateOne.update.$set.delivery_status).toBe(
      AdminEmailDeliveryStatusEnum.DELIVERED,
    );
    expect(op.updateOne.filter.delivery_status.$in.sort()).toEqual(
      [
        AdminEmailDeliveryStatusEnum.PENDING,
        AdminEmailDeliveryStatusEnum.PROCESSED,
        AdminEmailDeliveryStatusEnum.DEFERRED,
      ].sort(),
    );
  });

  it("never lets a late deferred event overwrite delivered or a bounce", () => {
    const op = statusOp(buildRecipientUpdates(evt("deferred", { response: "try later" })))!;
    expect(op.updateOne.filter.delivery_status.$in.sort()).toEqual(
      [AdminEmailDeliveryStatusEnum.PENDING, AdminEmailDeliveryStatusEnum.PROCESSED].sort(),
    );
    expect(op.updateOne.update.$set.delivery_reason).toBe("try later");
  });

  it("marks dropped as final", () => {
    const op = statusOp(buildRecipientUpdates(evt("dropped", { reason: "Bounced Address" })))!;
    expect(op.updateOne.update.$set).toMatchObject({
      delivery_status: AdminEmailDeliveryStatusEnum.DROPPED,
      delivery_reason: "Bounced Address",
    });
    expect(op.updateOne.filter.delivery_status.$in).not.toContain(
      AdminEmailDeliveryStatusEnum.BOUNCED,
    );
  });

  it("records clicks and spam reports, each proving delivery", () => {
    const click = buildRecipientUpdates(evt("click", { url: "https://x.test" }));
    expect(click.find((op) => op.updateOne.update.$inc?.click_count)).toBeDefined();
    expect(statusOp(click)!.updateOne.update.$set.delivery_status).toBe(
      AdminEmailDeliveryStatusEnum.DELIVERED,
    );

    const spam = buildRecipientUpdates(evt("spamreport"));
    expect(spam.find((op) => op.updateOne.update.$set?.spam_reported)).toBeDefined();
    expect(statusOp(spam)!.updateOne.update.$set.delivery_status).toBe(
      AdminEmailDeliveryStatusEnum.DELIVERED,
    );

  });

  it("maps bounce types to BOUNCED or BLOCKED", () => {
    expect(
      statusOp(buildRecipientUpdates(evt("bounce", { type: "bounce" })))!.updateOne.update.$set
        .delivery_status,
    ).toBe(AdminEmailDeliveryStatusEnum.BOUNCED);
    expect(
      statusOp(buildRecipientUpdates(evt("bounce", { type: "blocked", reason: "550" })))!
        .updateOne.update.$set,
    ).toMatchObject({
      delivery_status: AdminEmailDeliveryStatusEnum.BLOCKED,
      delivery_reason: "550",
    });
  });

  it("records opens, counts machine opens, and marks the email delivered", () => {
    const ops = buildRecipientUpdates(evt("open", { sg_machine_open: true }));
    const openOp = ops.find((op) => op.updateOne.update.$set?.opened)!;
    expect(openOp.updateOne.update.$inc).toEqual({ open_count: 1, machine_open_count: 1 });
    expect(statusOp(ops)!.updateOne.update.$set.delivery_status).toBe(
      AdminEmailDeliveryStatusEnum.DELIVERED,
    );
  });

  it("scopes every update to the recipient, campaign and email", () => {
    const e = evt("click");
    for (const op of buildRecipientUpdates(e)) {
      expect(op.updateOne.filter).toMatchObject({
        _id: e.recipient_id,
        campaign_id: e.campaign_id,
        email: "v@example.com",
      });
    }
  });
});
