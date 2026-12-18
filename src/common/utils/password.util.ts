import * as bcrypt from "bcryptjs";

export class PasswordUtil {
  private static readonly SALT_ROUNDS = 12;

  /**
   * Hash a password using bcrypt
   */
  static async hashPassword(password: string): Promise<string> {
    return bcrypt.hash(password, this.SALT_ROUNDS);
  }

  /**
   * Compare a plain text password with a hashed password
   */
  static async comparePassword(
    plainPassword: string,
    hashedPassword: string
  ): Promise<boolean> {
    return bcrypt.compare(plainPassword, hashedPassword);
  }

  /**
   * Validate password strength according to requirements
   * - Minimum 8 characters
   * - At least 1 uppercase letter
   * - At least 1 lowercase letter
   * - At least 1 number
   * - At least 1 special character
   */
  static validatePasswordStrength(password: string): {
    isValid: boolean;
    errors: string[];
  } {
    const errors: string[] = [];

    if (password.length < 8) {
      errors.push("Password must be at least 8 characters long");
    }

    if (!/[A-Z]/.test(password)) {
      errors.push("Password must contain at least 1 uppercase letter");
    }

    if (!/[a-z]/.test(password)) {
      errors.push("Password must contain at least 1 lowercase letter");
    }

    if (!/\d/.test(password)) {
      errors.push("Password must contain at least 1 number");
    }

    if (!/[@$!%*?&]/.test(password)) {
      errors.push(
        "Password must contain at least 1 special character (@$!%*?&)"
      );
    }

    return {
      isValid: errors.length === 0,
      errors,
    };
  }

  /**
   * Validate current password format (basic validation)
   */
  static validateCurrentPassword(currentPassword: string): {
    isValid: boolean;
    errors: string[];
  } {
    const errors: string[] = [];

    if (!currentPassword || currentPassword.trim() === "") {
      errors.push("Current password is required");
    }

    if (currentPassword && currentPassword.length < 1) {
      errors.push("Current password cannot be empty");
    }

    if (
      currentPassword &&
      currentPassword.length > 0 &&
      currentPassword.trim() === ""
    ) {
      errors.push("Current password cannot contain only spaces");
    }

    return {
      isValid: errors.length === 0,
      errors,
    };
  }

  /**
   * Get password requirements as a formatted string
   */
  static getPasswordRequirements(): string {
    return (
      "Password must contain:\n" +
      "• At least 8 characters\n" +
      "• At least 1 uppercase letter (A-Z)\n" +
      "• At least 1 lowercase letter (a-z)\n" +
      "• At least 1 number (0-9)\n" +
      "• At least 1 special character (@$!%*?&)"
    );
  }
}
