import { BadRequestException, ForbiddenException } from "@nestjs/common";
import { ConfigService } from "@nestjs/config";
import { AdminEmailAudienceEnum } from "../../../common/constants/admin-email.constant";
import { AdminEmailAudienceService } from "./admin-email-audience.service";

describe("AdminEmailAudienceService custom recipients", () => {
  const vendorModel = {
    aggregate: jest.fn(),
    countDocuments: jest.fn(),
  } as any;

  const make = (env: Record<string, string | undefined>) =>
    new AdminEmailAudienceService(vendorModel, {
      get: (key: string) => env[key],
    } as unknown as ConfigService);

  const CUSTOM = AdminEmailAudienceEnum.CUSTOM_EMAILS;

  it("is on by default in every environment, production included", () => {
    expect(make({ NODE_ENV: "development" }).customRecipientsEnabled).toBe(true);
    expect(make({ NODE_ENV: "production" }).customRecipientsEnabled).toBe(true);
  });

  it("is off only when ADMIN_EMAIL_ALLOW_CUSTOM_RECIPIENTS=false", () => {
    expect(
      make({ NODE_ENV: "production", ADMIN_EMAIL_ALLOW_CUSTOM_RECIPIENTS: "false" })
        .customRecipientsEnabled,
    ).toBe(false);
    expect(
      make({ NODE_ENV: "production", ADMIN_EMAIL_ALLOW_CUSTOM_RECIPIENTS: "true" })
        .customRecipientsEnabled,
    ).toBe(true);
  });

  it("resolves typed addresses, deduplicated, without touching vendors", async () => {
    const result = await make({ NODE_ENV: "development" }).resolve(CUSTOM, undefined, [
      "Tester@Example.com",
      "tester@example.com",
      "qa@example.com",
    ]);
    expect(result.recipients.map((r) => r.email)).toEqual([
      "tester@example.com",
      "qa@example.com",
    ]);
    expect(result.recipients[0].user_id).toBeUndefined();
    expect(result).toMatchObject({ requested: 3, skipped: 1 });
    expect(vendorModel.aggregate).not.toHaveBeenCalled();
  });

  it("refuses when disabled", async () => {
    await expect(
      make({ ADMIN_EMAIL_ALLOW_CUSTOM_RECIPIENTS: "false" }).resolve(CUSTOM, undefined, [
        "a@example.com",
      ]),
    ).rejects.toBeInstanceOf(ForbiddenException);
  });

  it("requires at least one and at most 50 addresses", async () => {
    const svc = make({ NODE_ENV: "development" });
    await expect(svc.resolve(CUSTOM, undefined, [])).rejects.toBeInstanceOf(
      BadRequestException,
    );
    const tooMany = Array.from({ length: 51 }, (_, i) => `u${i}@example.com`);
    await expect(svc.resolve(CUSTOM, undefined, tooMany)).rejects.toBeInstanceOf(
      BadRequestException,
    );
  });
});

describe("AdminEmailAudienceDto custom_emails validation", () => {
  // eslint-disable-next-line @typescript-eslint/no-var-requires
  const { plainToInstance } = require("class-transformer");
  // eslint-disable-next-line @typescript-eslint/no-var-requires
  const { validate } = require("class-validator");
  // eslint-disable-next-line @typescript-eslint/no-var-requires
  const { AdminEmailAudienceDto } = require("../dto/admin-email.dto");

  const check = async (custom_emails: unknown) => {
    const dto = plainToInstance(AdminEmailAudienceDto, {
      audience: AdminEmailAudienceEnum.CUSTOM_EMAILS,
      custom_emails,
    });
    return { dto, errors: await validate(dto) };
  };

  it("accepts a JSON array string from multipart and lowercases it", async () => {
    const { dto, errors } = await check('[" QA@Example.com ","dev@example.com"]');
    expect(errors).toHaveLength(0);
    expect(dto.custom_emails).toEqual(["qa@example.com", "dev@example.com"]);
  });

  it("rejects invalid addresses and empty lists", async () => {
    expect((await check(["good@example.com", "not-an-email"])).errors).toHaveLength(1);
    expect((await check([])).errors).toHaveLength(1);
    expect((await check(undefined)).errors).toHaveLength(1);
  });
});
