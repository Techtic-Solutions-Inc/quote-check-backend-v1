export enum DocumentTypeEnum {
  BUSINESS_LICENSE = "business_license",
  WORKMANS_COMPENSATION = "workmans_compensation",
  INSURANCE_CERTIFICATE = "insurance_certificate",
  OTHER = "other",
}

export const DOCUMENT_TYPE_LABELS = {
  [DocumentTypeEnum.BUSINESS_LICENSE]: "Business License",
  [DocumentTypeEnum.WORKMANS_COMPENSATION]: "Workman's Compensation",
  [DocumentTypeEnum.INSURANCE_CERTIFICATE]: "Insurance Certificate",
  [DocumentTypeEnum.OTHER]: "Other",
};

export const DOCUMENT_TYPES = Object.values(DocumentTypeEnum);

/**
 * Document types that are required for vendor registration
 */
export const REQUIRED_DOCUMENT_TYPES = [
  DocumentTypeEnum.BUSINESS_LICENSE,
  DocumentTypeEnum.WORKMANS_COMPENSATION,
  DocumentTypeEnum.INSURANCE_CERTIFICATE,
];
