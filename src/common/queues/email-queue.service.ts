import { Injectable } from "@nestjs/common";
import { InjectQueue } from "@nestjs/bull";
import { Queue } from "bull";
import { EmailJobData } from "./email-queue.processor";

@Injectable()
export class EmailQueueService {
  constructor(
    @InjectQueue("email-queue") private readonly email_queue: Queue
  ) {}

  /**
   * Add email job to queue with optional deduplication
   * @param email_data Email job data
   * @param options Job options (delay, attempts, etc.)
   * @param deduplicationKey Optional key to prevent duplicate jobs
   * @returns Job instance
   */
  async addEmailJob(
    email_data: EmailJobData,
    options?: {
      delay?: number;
      attempts?: number;
      backoff?: number | { type: string; delay: number };
      priority?: number;
    },
    deduplicationKey?: string
  ) {
    const jobOptions: any = {
      attempts: options?.attempts || 3,
      backoff: options?.backoff || {
        type: "exponential",
        delay: 2000,
      },
      delay: options?.delay || 0,
      priority: options?.priority || 0,
    };

    // Add deduplication if key is provided
    if (deduplicationKey) {
      jobOptions.jobId = `email_${deduplicationKey}`;
    }

    return await this.email_queue.add("send-email", email_data, jobOptions);
  }

  /**
   * Get job by ID
   * @param job_id Job ID
   * @returns Job instance or null
   */
  async getJob(job_id: string) {
    return await this.email_queue.getJob(job_id);
  }

  /**
   * Get all jobs in the queue
   * @returns Array of jobs
   */
  async getJobs() {
    return await this.email_queue.getJobs([
      "waiting",
      "active",
      "completed",
      "failed",
      "delayed",
    ]);
  }

  /**
   * Get queue statistics
   * @returns Queue statistics
   */
  async getQueueStats() {
    const [waiting, active, completed, failed, delayed] = await Promise.all([
      this.email_queue.getWaitingCount(),
      this.email_queue.getActiveCount(),
      this.email_queue.getCompletedCount(),
      this.email_queue.getFailedCount(),
      this.email_queue.getDelayedCount(),
    ]);

    return {
      waiting,
      active,
      completed,
      failed,
      delayed,
      total: waiting + active + completed + failed + delayed,
    };
  }

  /**
   * Clean completed jobs older than specified time
   * @param grace Grace period in milliseconds
   * @param limit Maximum number of jobs to clean
   * @returns Number of cleaned jobs
   */
  async cleanCompletedJobs(
    grace: number = 24 * 60 * 60 * 1000,
    limit: number = 1000
  ) {
    return await this.email_queue.clean(grace, "completed", limit);
  }

  /**
   * Clean failed jobs older than specified time
   * @param grace Grace period in milliseconds
   * @param limit Maximum number of jobs to clean
   * @returns Number of cleaned jobs
   */
  async cleanFailedJobs(
    grace: number = 7 * 24 * 60 * 60 * 1000,
    limit: number = 1000
  ) {
    return await this.email_queue.clean(grace, "failed", limit);
  }

  /**
   * Pause the queue
   */
  async pause() {
    await this.email_queue.pause();
  }

  /**
   * Resume the queue
   */
  async resume() {
    await this.email_queue.resume();
  }

  /**
   * Check if queue is paused
   * @returns Boolean indicating if queue is paused
   */
  async isPaused() {
    return await this.email_queue.isPaused();
  }
}
