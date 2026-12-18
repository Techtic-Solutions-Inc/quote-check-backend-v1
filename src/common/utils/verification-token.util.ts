import { Injectable } from "@nestjs/common";
import { randomBytes, randomInt } from "crypto";

@Injectable()
export class VerificationTokenUtil {
  /**
   * Generate a secure random verification token
   * @returns A 32-character hexadecimal token
   */
  generateToken(): string {
    return randomBytes(16).toString("hex");
  }

  /**
   * Generate a numeric verification code (for SMS or alternative verification)
   * @param length Length of the numeric code (default: 6)
   * @returns A numeric verification code
   */
  generateNumericCode(length: number = 6): string {
    const min = Math.pow(10, length - 1);
    const max = Math.pow(10, length) - 1;
    return randomInt(min, max + 1).toString();
  }

  /**
   * Check if a token has expired based on created_at timestamp
   * @param created_at The timestamp when the token was created
   * @param expiryHours Number of hours until expiry (default: 1)
   * @returns True if token is expired, false otherwise
   */
  isTokenExpired(created_at: Date, expiryHours: number = 1): boolean {
    if (!created_at) return true;

    const expiryTime = new Date(created_at);
    expiryTime.setHours(expiryTime.getHours() + expiryHours);

    return new Date() > expiryTime;
  }

  /**
   * Calculate remaining time until token expires
   * @param created_at The timestamp when the token was created
   * @param expiryHours Number of hours until expiry (default: 1)
   * @returns Remaining time in milliseconds, negative if expired
   */
  getRemainingTime(created_at: Date, expiryHours: number = 1): number {
    if (!created_at) return -1;

    const expiryTime = new Date(created_at);
    expiryTime.setHours(expiryTime.getHours() + expiryHours);

    return expiryTime.getTime() - new Date().getTime();
  }

  /**
   * Generate a secure random string for additional security
   * @param length Length of the string (default: 16)
   * @returns A random alphanumeric string
   */
  generateRandomString(length: number = 16): string {
    const chars =
      "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789";
    let result = "";
    for (let i = 0; i < length; i++) {
      result += chars.charAt(randomInt(0, chars.length));
    }
    return result;
  }
}
