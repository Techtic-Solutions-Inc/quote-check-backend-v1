import { Injectable } from "@nestjs/common";
import { InjectModel } from "@nestjs/mongoose";
import { Model, Types } from "mongoose";
import { User, UserDocument } from "../../database/schemas/user.schema";
import { Guest, GuestDocument } from "../../database/schemas/guest.schema";
import { RoleEnum } from "../constants/roles.constant";

@Injectable()
export class QuoteUploadService {
  constructor(
    @InjectModel(User.name) private userModel: Model<UserDocument>,
    @InjectModel(Guest.name) private guestModel: Model<GuestDocument>
  ) {}

  /**
   * Increment quote upload count for a user or guest
   * @param userId - User or guest ID
   * @param role - Role of the user (USER, VENDOR, ADMIN, GUEST)
   * @returns Updated quote upload count
   */
  async incrementQuoteUploadCount(
    userId: string,
    role: RoleEnum
  ): Promise<number> {
    const now = new Date();

    if (role === RoleEnum.GUEST) {
      const guest = await this.guestModel
        .findById(new Types.ObjectId(userId))
        .exec();
      if (!guest) {
        throw new Error("Guest not found");
      }

      guest.quote_uploads_count = (guest.quote_uploads_count || 0) + 1;
      guest.last_quote_upload_at = now;
      await guest.save();

      return guest.quote_uploads_count;
    }

    const user = await this.userModel
      .findById(new Types.ObjectId(userId))
      .exec();
    if (!user) {
      throw new Error("User not found");
    }

    if (role === RoleEnum.VENDOR) {
      user.vendor_quote_submissions_used =
        (user.vendor_quote_submissions_used || 0) + 1;
      user.last_vendor_quote_submission_at = now;
      await user.save();
      return user.vendor_quote_submissions_used || 0;
    }

    user.quote_uploads_count = (user.quote_uploads_count || 0) + 1;
    user.last_quote_upload_at = now;
    await user.save();

    return user.quote_uploads_count;
  }

  /**
   * Decrement quote upload count for a user or guest (when cancelling an upload)
   * @param userId - User or guest ID
   * @param role - Role of the user (USER, VENDOR, ADMIN, GUEST)
   * @returns Updated quote upload count
   */
  async decrementQuoteUploadCount(
    userId: string,
    role: RoleEnum
  ): Promise<number> {
    if (role === RoleEnum.GUEST) {
      const guest = await this.guestModel
        .findById(new Types.ObjectId(userId))
        .exec();
      if (!guest) {
        throw new Error("Guest not found");
      }

      // Don't go below 0
      guest.quote_uploads_count = Math.max(
        0,
        (guest.quote_uploads_count || 0) - 1
      );
      await guest.save();

      return guest.quote_uploads_count;
    }

    const user = await this.userModel
      .findById(new Types.ObjectId(userId))
      .exec();
    if (!user) {
      throw new Error("User not found");
    }

    if (role === RoleEnum.VENDOR) {
      user.vendor_quote_submissions_used = Math.max(
        0,
        (user.vendor_quote_submissions_used || 0) - 1
      );
      await user.save();
      return user.vendor_quote_submissions_used || 0;
    }

    // Don't go below 0
    user.quote_uploads_count = Math.max(0, (user.quote_uploads_count || 0) - 1);
    await user.save();

    return user.quote_uploads_count;
  }

  /**
   * Get current quote upload count for a user or guest
   * @param userId - User or guest ID
   * @param role - Role of the user
   * @returns Current quote upload count
   */
  async getQuoteUploadCount(userId: string, role: RoleEnum): Promise<number> {
    if (role === RoleEnum.GUEST) {
      const guest = await this.guestModel
        .findById(new Types.ObjectId(userId))
        .exec();
      return guest?.quote_uploads_count || 0;
    }

    const user = await this.userModel
      .findById(new Types.ObjectId(userId))
      .exec();

    if (role === RoleEnum.VENDOR) {
      return user?.vendor_quote_submissions_used || 0;
    }

    return user?.quote_uploads_count || 0;
  }

  /**
   * Reset quote upload count for a user or guest (useful for subscription resets)
   * @param userId - User or guest ID
   * @param role - Role of the user
   * @returns Reset quote upload count (0)
   */
  async resetQuoteUploadCount(userId: string, role: RoleEnum): Promise<number> {
    if (role === RoleEnum.GUEST) {
      await this.guestModel
        .findByIdAndUpdate(new Types.ObjectId(userId), {
          quote_uploads_count: 0,
          last_quote_upload_at: null,
        })
        .exec();
      return 0;
    }

    if (role === RoleEnum.VENDOR) {
      await this.userModel
        .findByIdAndUpdate(new Types.ObjectId(userId), {
          vendor_quote_submissions_used: 0,
          last_vendor_quote_submission_at: null,
        })
        .exec();
      return 0;
    }

    await this.userModel
      .findByIdAndUpdate(new Types.ObjectId(userId), {
        quote_uploads_count: 0,
        last_quote_upload_at: null,
      })
      .exec();

    return 0;
  }

  /**
   * Check if user/guest has exceeded their quote upload limit
   * @param userId - User or guest ID
   * @param role - Role of the user
   * @param limit - Maximum allowed quote uploads (-1 for unlimited)
   * @returns True if limit exceeded, false otherwise
   */
  async hasExceededQuoteUploadLimit(
    userId: string,
    role: RoleEnum,
    limit: number
  ): Promise<boolean> {
    // If limit is -1, it means unlimited, so never exceeded
    if (limit === -1) {
      return false;
    }

    const currentCount = await this.getQuoteUploadCount(userId, role);
    return currentCount >= limit;
  }

  /**
   * Get quote upload statistics for subscription management
   * @param userId - User or guest ID
   * @param role - Role of the user
   * @returns Quote upload statistics
   */
  async getQuoteUploadStats(userId: string, role: RoleEnum) {
    if (role === RoleEnum.GUEST) {
      const guest = await this.guestModel
        .findById(new Types.ObjectId(userId))
        .exec();
      return {
        quote_uploads_count: guest?.quote_uploads_count || 0,
        last_quote_upload_at: guest?.last_quote_upload_at,
        created_at: guest?.created_at,
      };
    } else {
      const user = await this.userModel
        .findById(new Types.ObjectId(userId))
        .exec();
      return {
        quote_uploads_count:
          role === RoleEnum.VENDOR
            ? user?.vendor_quote_submissions_used || 0
            : user?.quote_uploads_count || 0,
        last_quote_upload_at:
          role === RoleEnum.VENDOR
            ? user?.last_vendor_quote_submission_at
            : user?.last_quote_upload_at,
        created_at: user?.created_at,
      };
    }
  }
}
