import {
  BadRequestException,
  ForbiddenException,
  NotFoundException,
} from "@nestjs/common";
import { Types } from "mongoose";
import { QuoteService } from "./quote.service";
import { RoleEnum } from "../../common/constants/roles.constant";

const ADMIN = {
  _id: new Types.ObjectId().toString(),
  role: RoleEnum.ADMIN,
} as any;

function buildService(modifiedCount: number) {
  const quoteUploadModel = {
    updateMany: jest.fn(async () => ({ modifiedCount })),
  };
  // Models that archiving must never touch (customer data, invites, bids).
  const untouched = {
    find: jest.fn(),
    findOne: jest.fn(),
    deleteMany: jest.fn(),
    updateMany: jest.fn(),
  };

  const service = new QuoteService(
    quoteUploadModel as any,
    untouched as any, // processed quotes
    untouched as any, // invite bids
    untouched as any, // vendor invite tracking
    untouched as any, // vendor bid submissions
    untouched as any, // users
    {} as any,
    {} as any,
    {} as any,
  );

  return { service, quoteUploadModel, untouched };
}

describe("QuoteService.adminArchiveQuoteUploads", () => {
  it("rejects non-admin users (sub-admin, customer)", async () => {
    const { service, quoteUploadModel } = buildService(1);
    for (const role of [RoleEnum.SUB_ADMIN, RoleEnum.USER]) {
      await expect(
        service.adminArchiveQuoteUploads({ _id: "x", role } as any, ["a"]),
      ).rejects.toBeInstanceOf(ForbiddenException);
    }
    expect(quoteUploadModel.updateMany).not.toHaveBeenCalled();
  });

  it("requires at least one valid id", async () => {
    const { service } = buildService(1);
    await expect(
      service.adminArchiveQuoteUploads(ADMIN, []),
    ).rejects.toBeInstanceOf(BadRequestException);
    await expect(
      service.adminArchiveQuoteUploads(ADMIN, ["not-an-id"]),
    ).rejects.toBeInstanceOf(BadRequestException);
  });

  it("sets only the archive fields and never deletes or touches other data", async () => {
    const id = new Types.ObjectId().toString();
    const { service, quoteUploadModel, untouched } = buildService(1);

    const res = await service.adminArchiveQuoteUploads(ADMIN, [id]);

    expect(res.message).toBe("Quote archived successfully");
    const [filter, update] = (quoteUploadModel.updateMany as jest.Mock).mock
      .calls[0];
    expect(filter.uploader_role).toBe(RoleEnum.USER);
    expect(filter.archived_at).toEqual({ $exists: false });
    // Quotes the customer deleted are already in the archive.
    expect(filter.deleted_at).toBeNull();
    expect(Object.keys(update.$set).sort()).toEqual([
      "archived_at",
      "archived_by",
    ]);
    expect(update.$set.archived_at).toBeInstanceOf(Date);
    expect(update.$set.archived_by.toString()).toBe(ADMIN._id);
    // Customer-facing soft delete must not be set by archiving.
    expect(update.$set.deleted_at).toBeUndefined();

    for (const fn of Object.values(untouched)) {
      expect(fn).not.toHaveBeenCalled();
    }
  });

  it("returns not found when the quote is missing or already archived", async () => {
    const { service } = buildService(0);
    await expect(
      service.adminArchiveQuoteUploads(ADMIN, [
        new Types.ObjectId().toString(),
      ]),
    ).rejects.toBeInstanceOf(NotFoundException);
  });

  it("archives several quotes in one call", async () => {
    const ids = [
      new Types.ObjectId().toString(),
      new Types.ObjectId().toString(),
    ];
    const { service } = buildService(2);
    const res = await service.adminArchiveQuoteUploads(ADMIN, ids);
    expect(res.message).toBe("Quotes archived successfully (2/2)");
  });
});

describe("QuoteService admin archive scope (customer-deleted quotes)", () => {
  const scope = (archived: boolean) =>
    (buildService(0).service as any).adminArchiveScope(archived);

  it("main admin list: not archived and not deleted by the customer", () => {
    expect(scope(false)).toEqual({
      archived_at: { $exists: false },
      deleted_at: null,
    });
  });

  it("archived filter: archived by an admin OR deleted by the customer", () => {
    expect(scope(true)).toEqual({
      $or: [{ archived_at: { $exists: true } }, { deleted_at: { $ne: null } }],
    });
  });
});

describe("QuoteService.getQuoteUploadById deleted quotes", () => {
  function captureFilter() {
    const findOne = jest.fn(() => ({
      select: () => ({ lean: async () => null }),
    }));
    const { service } = buildService(0);
    (service as any).quoteUploadModel = { findOne };
    return { service, findOne };
  }

  it("admins can open a quote the customer deleted", async () => {
    const { service, findOne } = captureFilter();
    await service
      .getQuoteUploadById(new Types.ObjectId().toString(), ADMIN)
      .catch(() => undefined);
    expect((findOne.mock.calls[0] as any[])[0].deleted_at).toBeUndefined();
  });

  it("customers still cannot see their deleted quotes", async () => {
    const customer = {
      _id: new Types.ObjectId().toString(),
      role: RoleEnum.USER,
    } as any;
    const { service, findOne } = captureFilter();
    await service
      .getQuoteUploadById(new Types.ObjectId().toString(), customer)
      .catch(() => undefined);
    const filter = (findOne.mock.calls[0] as any[])[0];
    expect(filter.deleted_at).toEqual({ $exists: false });
    expect(filter.uploader_id.toString()).toBe(customer._id);
  });
});
