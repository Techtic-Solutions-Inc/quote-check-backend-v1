import { HttpException } from "@nestjs/common";
import { Response } from "express";

export function getOAuthFrontendBaseUrl(): string {
  return (process.env.FRONTEND_URL || "http://localhost:3000").replace(
    /\/$/,
    "",
  );
}

function extractErrorMessage(error: unknown): string {
  if (error instanceof HttpException) {
    const response = error.getResponse();
    if (typeof response === "string") {
      return response;
    }
    const message = (response as { message?: string | string[] })?.message;
    if (Array.isArray(message)) {
      return String(message[0]);
    }
    if (message) {
      return String(message);
    }
    return error.message;
  }

  if (error instanceof Error && error.message) {
    return error.message;
  }

  return "";
}

export function getOAuthErrorQuery(error: unknown): {
  error: string;
  message: string;
} {
  const message = extractErrorMessage(error);
  const lower = message.toLowerCase();

  if (lower.includes("vendor")) {
    return {
      error: "vendor_account",
      message:
        "This account is already registered as a vendor. Please log in through the vendor portal.",
    };
  }

  if (
    lower.includes("not registered as a customer") ||
    lower.includes("role mismatch")
  ) {
    return {
      error: "role_mismatch",
      message: message || "This email is not registered as a customer account.",
    };
  }

  return {
    error: "oauth_failed",
    message: "Social login failed. Please try again.",
  };
}

export function redirectOAuthFailure(res: Response, error: unknown): void {
  const frontendUrl = getOAuthFrontendBaseUrl();
  const params = new URLSearchParams(getOAuthErrorQuery(error));
  res.redirect(`${frontendUrl}/login?${params.toString()}`);
}
