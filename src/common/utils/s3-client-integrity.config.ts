/**
 * Disables AWS SDK v3 default CRC32 checksums on S3 requests.
 * Required for browser presigned PUT uploads and for S3-compatible providers
 * (e.g. DigitalOcean Spaces) that do not honor checksum query params on presigned URLs.
 */
export const S3_PRESIGN_COMPATIBLE_CLIENT_CONFIG = {
  requestChecksumCalculation: "WHEN_REQUIRED" as const,
  responseChecksumValidation: "WHEN_REQUIRED" as const,
};
