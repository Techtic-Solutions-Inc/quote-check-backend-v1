import {
  BadRequestException,
  ForbiddenException,
  Injectable,
} from "@nestjs/common";
import { ConfigService } from "@nestjs/config";
import { InjectModel } from "@nestjs/mongoose";
import { Model, PipelineStage, Types } from "mongoose";
import {
  ADMIN_EMAIL_LIMITS,
  AdminEmailAudienceEnum,
} from "../../../common/constants/admin-email.constant";
import { RoleEnum } from "../../../common/constants/roles.constant";
import { UserStatusEnum } from "../../../common/constants/user-status.constant";
import { VendorStatusEnum } from "../../../common/constants/vendor-status.constant";
import { Vendor } from "../../../database/schemas/vendor.schema";

export interface ResolvedRecipient {
  /** Not set for custom recipients. */
  vendor_id?: Types.ObjectId;
  user_id?: Types.ObjectId;
  email: string;
  name: string;
  business_name?: string;
}

export interface AudienceResolution {
  recipients: ResolvedRecipient[];
  /** SELECTED_VENDORS / CUSTOM_EMAILS only: how many were sent. */
  requested?: number;
  /** Vendors left out: deleted account, no email, or duplicate email. */
  skipped: number;
}

/**
 * Who each audience means. Every audience leaves out vendors whose user
 * account is deleted (status DELETED or deleted_at set), whose user is not a
 * VENDOR, or who have no email. A vendor whose email repeats is mailed once.
 */
@Injectable()
export class AdminEmailAudienceService {
  constructor(
    @InjectModel(Vendor.name) private readonly vendorModel: Model<Vendor>,
    private readonly configService: ConfigService,
  ) {}

  /**
   * Sending to typed-in addresses (CUSTOM_EMAILS). On in every environment;
   * ADMIN_EMAIL_ALLOW_CUSTOM_RECIPIENTS=false turns it off.
   */
  get customRecipientsEnabled(): boolean {
    const flag = this.configService
      .get<string>("ADMIN_EMAIL_ALLOW_CUSTOM_RECIPIENTS")
      ?.trim()
      .toLowerCase();
    return flag !== "false";
  }

  async resolve(
    audience: AdminEmailAudienceEnum,
    vendorIds?: string[],
    customEmails?: string[],
  ): Promise<AudienceResolution> {
    if (audience === AdminEmailAudienceEnum.CUSTOM_EMAILS) {
      return this.resolveCustomEmails(customEmails);
    }

    const vendorMatch: Record<string, any> = {};
    let requested: number | undefined;

    switch (audience) {
      case AdminEmailAudienceEnum.ALL_VENDORS:
        break;
      case AdminEmailAudienceEnum.VERIFIED_VENDORS:
        vendorMatch.status = VendorStatusEnum.VERIFIED;
        break;
      case AdminEmailAudienceEnum.PENDING_VENDORS:
        vendorMatch.status = VendorStatusEnum.PENDING;
        break;
      case AdminEmailAudienceEnum.SELECTED_VENDORS: {
        const unique = [...new Set(vendorIds ?? [])];
        if (unique.length === 0) {
          throw new BadRequestException("Select at least one vendor.");
        }
        if (unique.some((id) => !Types.ObjectId.isValid(id))) {
          throw new BadRequestException("One or more vendor IDs are invalid.");
        }
        requested = unique.length;
        vendorMatch._id = { $in: unique.map((id) => new Types.ObjectId(id)) };
        break;
      }
      default:
        throw new BadRequestException("Unknown audience.");
    }

    const pipeline: PipelineStage[] = [
      { $match: vendorMatch },
      {
        $lookup: {
          from: "users",
          localField: "user_id",
          foreignField: "_id",
          as: "user",
        },
      },
      { $unwind: "$user" },
      {
        $match: {
          "user.role": RoleEnum.VENDOR,
          "user.status": { $ne: UserStatusEnum.DELETED },
          "user.deleted_at": null,
          "user.email": { $type: "string", $ne: "" },
        },
      },
      {
        $project: {
          _id: 0,
          vendor_id: "$_id",
          user_id: "$user._id",
          email: "$user.email",
          first_name: "$user.first_name",
          last_name: "$user.last_name",
          business_name: 1,
        },
      },
      { $sort: { email: 1 } },
    ];

    const rows = await this.vendorModel.aggregate(pipeline).exec();
    const matchedBeforeDedupe =
      requested ?? (await this.vendorModel.countDocuments(vendorMatch).exec());

    const seen = new Set<string>();
    const recipients: ResolvedRecipient[] = [];
    for (const row of rows) {
      const email = String(row.email).trim().toLowerCase();
      if (!email || seen.has(email)) continue;
      seen.add(email);
      recipients.push({
        vendor_id: row.vendor_id,
        user_id: row.user_id,
        email,
        name: [row.first_name, row.last_name].filter(Boolean).join(" ").trim(),
        business_name: row.business_name,
      });
    }

    return {
      recipients,
      requested,
      skipped: Math.max(0, matchedBeforeDedupe - recipients.length),
    };
  }

  /** Custom recipients: typed-in addresses, not linked to any user. */
  private resolveCustomEmails(customEmails?: string[]): AudienceResolution {
    if (!this.customRecipientsEnabled) {
      throw new ForbiddenException("Sending to custom email addresses is disabled.");
    }
    const requested = (customEmails ?? []).length;
    const unique = [
      ...new Set(
        (customEmails ?? []).map((e) => String(e).trim().toLowerCase()).filter(Boolean),
      ),
    ];
    if (unique.length === 0) {
      throw new BadRequestException("Enter at least one email address.");
    }
    if (unique.length > ADMIN_EMAIL_LIMITS.MAX_CUSTOM_RECIPIENTS) {
      throw new BadRequestException(
        `At most ${ADMIN_EMAIL_LIMITS.MAX_CUSTOM_RECIPIENTS} custom email addresses.`,
      );
    }
    return {
      recipients: unique.map((email) => ({ email, name: "" })),
      requested,
      skipped: requested - unique.length,
    };
  }
}
