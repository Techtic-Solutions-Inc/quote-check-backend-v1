export enum PlanStatusEnum {
  ACTIVE = "ACTIVE",
  INACTIVE = "INACTIVE",
}

export const PLAN_STATUS_LABELS = {
  [PlanStatusEnum.ACTIVE]: "Active",
  [PlanStatusEnum.INACTIVE]: "Inactive",
} as const;

export const PLAN_STATUS_KEY = "plan_status";
