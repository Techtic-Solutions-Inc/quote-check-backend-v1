import { Processor, Process } from "@nestjs/bull";
import { Job } from "bull";
import { VerificationReminderService } from "./verification-reminder.service";

@Processor("verification-reminder")
export class VerificationReminderProcessor {
  constructor(
    private readonly verificationReminderService: VerificationReminderService,
  ) {}

  @Process("process-reminders")
  async handleProcessReminders(_job: Job): Promise<void> {
    await this.verificationReminderService.processReminders();
  }
}
