export enum UserStatusEnum {
  ACTIVE = "ACTIVE",
  INACTIVE = "INACTIVE",
  SUSPENDED = "SUSPENDED",
  DELETED = "DELETED",
}

export const USER_STATUS_LABELS = {
  [UserStatusEnum.ACTIVE]: "Active",
  [UserStatusEnum.INACTIVE]: "Inactive",
  [UserStatusEnum.SUSPENDED]: "Suspended",
  [UserStatusEnum.DELETED]: "Deleted",
} as const;
