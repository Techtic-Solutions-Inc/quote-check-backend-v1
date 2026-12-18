import { BadRequestException } from "@nestjs/common";
import { ADMIN_EMAIL_LIMITS } from "../../../common/constants/admin-email.constant";

/** The parts of a multer memory-storage file this feature uses. */
export interface UploadedEmailFile {
  originalname: string;
  mimetype: string;
  size: number;
  buffer: Buffer;
}

export interface ValidatedAttachment {
  file_name: string;
  mime_type: string;
  size: number;
  buffer: Buffer;
}

type Signature = (buf: Buffer) => boolean;

const startsWith =
  (...bytes: number[]): Signature =>
  (buf) =>
    buf.length >= bytes.length && bytes.every((b, i) => buf[i] === b);

const PDF = startsWith(0x25, 0x50, 0x44, 0x46); // %PDF
const PNG = startsWith(0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a);
const JPEG = startsWith(0xff, 0xd8, 0xff);
const GIF = startsWith(0x47, 0x49, 0x46, 0x38); // GIF8
const ZIP = startsWith(0x50, 0x4b, 0x03, 0x04); // docx/xlsx/pptx are zip
const OLE = startsWith(0xd0, 0xcf, 0x11, 0xe0, 0xa1, 0xb1, 0x1a, 0xe1); // doc/xls/ppt
const WEBP: Signature = (buf) =>
  buf.length >= 12 &&
  buf.toString("ascii", 0, 4) === "RIFF" &&
  buf.toString("ascii", 8, 12) === "WEBP";
/** Text files: no NUL bytes in the first 8 KB. */
const TEXT: Signature = (buf) => !buf.subarray(0, 8192).includes(0x00);

/**
 * Allowed attachment types. The content type sent to SendGrid comes from this
 * table, not from the browser, and the file's first bytes must match.
 */
const ALLOWED_TYPES: Record<string, { mime: string; check: Signature }> = {
  pdf: { mime: "application/pdf", check: PDF },
  doc: { mime: "application/msword", check: OLE },
  docx: {
    mime: "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
    check: ZIP,
  },
  xls: { mime: "application/vnd.ms-excel", check: OLE },
  xlsx: {
    mime: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
    check: ZIP,
  },
  ppt: { mime: "application/vnd.ms-powerpoint", check: OLE },
  pptx: {
    mime: "application/vnd.openxmlformats-officedocument.presentationml.presentation",
    check: ZIP,
  },
  csv: { mime: "text/csv", check: TEXT },
  txt: { mime: "text/plain", check: TEXT },
  png: { mime: "image/png", check: PNG },
  jpg: { mime: "image/jpeg", check: JPEG },
  jpeg: { mime: "image/jpeg", check: JPEG },
  gif: { mime: "image/gif", check: GIF },
  webp: { mime: "image/webp", check: WEBP },
};

export const ALLOWED_ATTACHMENT_EXTENSIONS = Object.keys(ALLOWED_TYPES);

/** Keeps a readable name but drops paths, control and header-breaking characters. */
export function sanitizeAttachmentFileName(originalName: string): string {
  const base = (originalName ?? "")
    .split(/[\\/]/)
    .pop()!
    .normalize("NFKC")
    .replace(/[\u0000-\u001f\u007f"<>:|?*;]/g, "")
    .replace(/\s+/g, " ")
    .trim();

  const dot = base.lastIndexOf(".");
  const ext = dot > 0 ? base.slice(dot + 1).toLowerCase() : "";
  let stem = dot > 0 ? base.slice(0, dot) : base;
  stem = stem.replace(/^\.+/, "").slice(0, 120).trim() || "attachment";

  return ext ? `${stem}.${ext}` : stem;
}

export function getAttachmentExtension(fileName: string): string {
  const dot = fileName.lastIndexOf(".");
  return dot > 0 ? fileName.slice(dot + 1).toLowerCase() : "";
}

/**
 * Image types allowed inside the message body. WebP and SVG are left out:
 * Outlook does not show WebP, and SVG can carry script.
 */
export const INLINE_IMAGE_EXTENSIONS = ["png", "jpg", "jpeg", "gif"];

export interface ValidatedInlineImage {
  /** Extension from the file's actual content (jpeg is stored as jpg). */
  ext: string;
  mime_type: string;
  buffer: Buffer;
}

/** Checks one image for the message body: type by content, not by name; size. */
export function validateEmailInlineImage(
  file: UploadedEmailFile | undefined,
): ValidatedInlineImage {
  if (!file?.buffer || file.buffer.length === 0) {
    throw new BadRequestException("Choose an image to upload.");
  }
  if (file.buffer.length > ADMIN_EMAIL_LIMITS.MAX_INLINE_IMAGE_BYTES) {
    throw new BadRequestException(
      `Images must be ${ADMIN_EMAIL_LIMITS.MAX_INLINE_IMAGE_BYTES / (1024 * 1024)} MB or smaller.`,
    );
  }

  // Pasted screenshots often have no useful name, so detect the type from
  // the bytes. The name's extension, if any, must agree with the content.
  const detected = (["png", "jpg", "gif"] as const).find((ext) =>
    ALLOWED_TYPES[ext].check(file.buffer),
  );
  const nameExt = getAttachmentExtension(
    sanitizeAttachmentFileName(file.originalname ?? ""),
  );
  const nameMatches =
    !nameExt ||
    !INLINE_IMAGE_EXTENSIONS.includes(nameExt) ||
    ALLOWED_TYPES[nameExt].check(file.buffer);

  if (!detected || !nameMatches) {
    throw new BadRequestException(
      `Only ${INLINE_IMAGE_EXTENSIONS.join(", ")} images can be inserted into an email.`,
    );
  }

  return {
    ext: detected,
    mime_type: ALLOWED_TYPES[detected].mime,
    buffer: file.buffer,
  };
}

export function validateEmailAttachments(
  files: UploadedEmailFile[] | undefined,
): ValidatedAttachment[] {
  const list = files ?? [];

  if (list.length > ADMIN_EMAIL_LIMITS.MAX_ATTACHMENTS) {
    throw new BadRequestException(
      `You can attach at most ${ADMIN_EMAIL_LIMITS.MAX_ATTACHMENTS} files.`,
    );
  }

  let total = 0;
  const result: ValidatedAttachment[] = [];

  for (const file of list) {
    const fileName = sanitizeAttachmentFileName(file.originalname);
    const ext = getAttachmentExtension(fileName);
    const type = ALLOWED_TYPES[ext];

    if (!type) {
      throw new BadRequestException(
        `"${fileName}" is not an allowed file type. Allowed: ${ALLOWED_ATTACHMENT_EXTENSIONS.join(", ")}.`,
      );
    }
    if (!file.buffer || file.size === 0 || file.buffer.length === 0) {
      throw new BadRequestException(`"${fileName}" is empty.`);
    }
    if (file.buffer.length > ADMIN_EMAIL_LIMITS.MAX_ATTACHMENT_BYTES) {
      throw new BadRequestException(
        `"${fileName}" is larger than ${ADMIN_EMAIL_LIMITS.MAX_ATTACHMENT_BYTES / (1024 * 1024)} MB.`,
      );
    }
    if (!type.check(file.buffer)) {
      throw new BadRequestException(
        `"${fileName}" does not look like a valid .${ext} file.`,
      );
    }

    total += file.buffer.length;
    result.push({
      file_name: fileName,
      mime_type: type.mime,
      size: file.buffer.length,
      buffer: file.buffer,
    });
  }

  if (total > ADMIN_EMAIL_LIMITS.MAX_TOTAL_ATTACHMENT_BYTES) {
    throw new BadRequestException(
      `Attachments are larger than ${ADMIN_EMAIL_LIMITS.MAX_TOTAL_ATTACHMENT_BYTES / (1024 * 1024)} MB in total.`,
    );
  }

  return result;
}
