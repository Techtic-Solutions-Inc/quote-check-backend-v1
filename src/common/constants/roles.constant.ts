export enum RoleEnum {
  ADMIN = "ADMIN",
  SUB_ADMIN = "SUB_ADMIN",
  VENDOR = "VENDOR",
  USER = "USER",
  GUEST = "GUEST",
}

export const ROLE_IDS = {
  ADMIN: "6863cea411be9016b7ccb7fc",
  SUB_ADMIN: "6863cea411be9016b7ccb800",
  VENDOR: "6863cea411be9016b7ccb7fd",
  USER: "6864c433bd9a07e78c77abff",
  GUEST: "6863cea411be9016b7ccb7fe",
} as const;

export const ROLE_KEY = "roles";
