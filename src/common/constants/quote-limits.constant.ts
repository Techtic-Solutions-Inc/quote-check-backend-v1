export enum SubscriptionTier {
  FREE = "FREE",
  BASIC = "BASIC",
  PREMIUM = "PREMIUM",
  ENTERPRISE = "ENTERPRISE",
}

export const QUOTE_UPLOAD_LIMITS = {
  [SubscriptionTier.FREE]: {
    total: 3,
  },
  [SubscriptionTier.BASIC]: {
    total: 1000,
  },
  [SubscriptionTier.PREMIUM]: {
    total: 10000,
  },
  [SubscriptionTier.ENTERPRISE]: {
    total: 100000,
  },
} as const;

export const DEFAULT_SUBSCRIPTION_TIER = SubscriptionTier.FREE;

// Guest users get free tier limits
export const GUEST_QUOTE_LIMITS = QUOTE_UPLOAD_LIMITS[SubscriptionTier.FREE];
