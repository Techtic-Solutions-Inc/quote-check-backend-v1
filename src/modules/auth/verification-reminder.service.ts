import { Injectable, Logger, OnModuleInit } from "@nestjs/common";
import { InjectModel } from "@nestjs/mongoose";
import { InjectQueue } from "@nestjs/bull";
import { ConfigService } from "@nestjs/config";
import { Model } from "mongoose";
import { Queue } from "bull";
import { User, UserDocument } from "../../database/schemas/user.schema";
import { RoleEnum } from "../../common/constants/roles.constant";
import { UserStatusEnum } from "../../common/constants/user-status.constant";
import { AuthService } from "./auth.service";

@Injectable()
export class VerificationReminderService implements OnModuleInit {
  private readonly logger = new Logger(VerificationReminderService.name);

  constructor(
    @InjectModel(User.name) private readonly userModel: Model<UserDocument>,
    private readonly authService: AuthService,
    @InjectQueue("verification-reminder")
    private readonly reminderQueue: Queue,
    private readonly configService: ConfigService,
  ) {}

  async onModuleInit(): Promise<void> {
    const cron =
      this.configService.get<string>("VERIFICATION_REMINDER_CRON") ||
      "0 0 * * *";

    const repeatableJobs = await this.reminderQueue.getRepeatableJobs();
    for (const job of repeatableJobs) {
      if (job.name === "process-reminders") {
        await this.reminderQueue.removeRepeatableByKey(job.key);
      }
    }

    await this.reminderQueue.add(
      "process-reminders",
      {},
      {
        repeat: { cron },
        jobId: "verification-reminder-daily",
        removeOnComplete: true,
      },
    );

    this.logger.log(`Verification reminder cron scheduled: ${cron}`);
  }

  async processReminders(): Promise<{
    eligible: number;
    sent: number;
    errors: number;
  }> {
    const intervalDays = parseInt(
      this.configService.get<string>("VERIFICATION_REMINDER_INTERVAL_DAYS") ||
        "5",
      10,
    );
    const maxReminders = parseInt(
      this.configService.get<string>("VERIFICATION_REMINDER_MAX_COUNT") || "5",
      10,
    );

    const cutoffDate = new Date();
    cutoffDate.setDate(cutoffDate.getDate() - intervalDays);

    this.logger.log(
      `Starting verification reminder job (interval: ${intervalDays} day(s), max reminders: ${maxReminders}, cutoff: ${cutoffDate.toISOString()})`,
    );

    const users = await this.userModel
      .find({
        role: { $in: [RoleEnum.USER, RoleEnum.VENDOR] },
        is_email_verified: false,
        status: { $ne: UserStatusEnum.DELETED },
        $expr: {
          $and: [
            {
              $lt: [
                { $ifNull: ["$verification_reminder_count", 0] },
                maxReminders,
              ],
            },
            {
              $lte: [
                {
                  $ifNull: [
                    "$email_verification_token.created_at",
                    "$created_at",
                  ],
                },
                cutoffDate,
              ],
            },
          ],
        },
      })
      .exec();

    const customerCount = users.filter((u) => u.role === RoleEnum.USER).length;
    const vendorCount = users.filter((u) => u.role === RoleEnum.VENDOR).length;

    this.logger.log(
      `Found ${users.length} unverified user(s) eligible for reminder email (${customerCount} customer(s), ${vendorCount} vendor(s))`,
    );

    if (users.length === 0) {
      this.logger.log("No verification reminder emails to send");
      return { eligible: 0, sent: 0, errors: 0 };
    }

    let sent = 0;
    let errors = 0;

    for (const user of users) {
      try {
        await this.authService.sendAutomatedVerificationReminder(user);
        sent++;
        this.logger.log(
          `Sent verification reminder ${user.verification_reminder_count ?? 0}/${maxReminders} to ${user.email}`,
        );
      } catch (error) {
        errors++;
        this.logger.error(
          `Failed to send verification reminder to ${user.email}: ${error.message}`,
        );
      }
    }

    this.logger.log(
      `Verification reminder job complete: ${users.length} eligible, ${sent} sent, ${errors} failed`,
    );

    return { eligible: users.length, sent, errors };
  }
}
