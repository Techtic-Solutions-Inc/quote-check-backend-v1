import { BadRequestException } from "@nestjs/common";
import {
  sanitizeAttachmentFileName,
  UploadedEmailFile,
  validateEmailAttachments,
  validateEmailInlineImage,
} from "./email-attachment.util";

const file = (name: string, bytes: Buffer | string, mimetype = "x/y"): UploadedEmailFile => {
  const buffer = typeof bytes === "string" ? Buffer.from(bytes) : bytes;
  return { originalname: name, mimetype, size: buffer.length, buffer };
};

const PDF = Buffer.concat([Buffer.from("%PDF-1.7\n"), Buffer.alloc(100, 1)]);
const PNG = Buffer.concat([
  Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
  Buffer.alloc(50, 1),
]);
const ZIP = Buffer.concat([Buffer.from([0x50, 0x4b, 0x03, 0x04]), Buffer.alloc(50, 1)]);

describe("validateEmailAttachments", () => {
  it("accepts valid files and sets the content type from the extension", () => {
    // At most 2 files per email, so check them two at a time.
    const result = [
      ...validateEmailAttachments([
        file("Price List.pdf", PDF, "application/octet-stream"),
        file("logo.PNG", PNG),
      ]),
      ...validateEmailAttachments([file("terms.docx", ZIP), file("rates.csv", "a,b\n1,2\n")]),
    ];
    expect(result.map((r) => [r.file_name, r.mime_type])).toEqual([
      ["Price List.pdf", "application/pdf"],
      ["logo.png", "image/png"],
      [
        "terms.docx",
        "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
      ],
      ["rates.csv", "text/csv"],
    ]);
  });

  it("returns nothing when there are no files", () => {
    expect(validateEmailAttachments(undefined)).toEqual([]);
  });

  it("rejects disallowed extensions", () => {
    expect(() => validateEmailAttachments([file("run.exe", "MZ")])).toThrow(
      BadRequestException,
    );
    expect(() => validateEmailAttachments([file("page.html", "<p>")])).toThrow(
      BadRequestException,
    );
    expect(() => validateEmailAttachments([file("noext", "abc")])).toThrow(
      BadRequestException,
    );
  });

  it("rejects a file whose content doesn't match its extension", () => {
    expect(() => validateEmailAttachments([file("fake.pdf", "MZ\x90\x00")])).toThrow(
      /does not look like a valid \.pdf/,
    );
    expect(() =>
      validateEmailAttachments([file("bin.txt", Buffer.from([0x41, 0x00, 0x42]))]),
    ).toThrow(BadRequestException);
  });

  it("rejects empty files, too many files and oversize totals", () => {
    expect(() => validateEmailAttachments([file("a.pdf", Buffer.alloc(0))])).toThrow(
      /empty/,
    );
    expect(() =>
      validateEmailAttachments(Array.from({ length: 3 }, (_, i) => file(`${i}.pdf`, PDF))),
    ).toThrow(/at most 2/);

    // Each under the 10 MB file limit, together over the 10 MB total.
    const big = Buffer.concat([Buffer.from("%PDF"), Buffer.alloc(6 * 1024 * 1024)]);
    expect(() => validateEmailAttachments([file("1.pdf", big), file("2.pdf", big)])).toThrow(
      /in total/,
    );
  });
});

describe("sanitizeAttachmentFileName", () => {
  it("strips paths and header-breaking characters", () => {
    expect(sanitizeAttachmentFileName("../../etc/passwd.pdf")).toBe("passwd.pdf");
    expect(sanitizeAttachmentFileName("C:\\Users\\a\\doc.pdf")).toBe("doc.pdf");
    expect(sanitizeAttachmentFileName('bad"\r\nname;.pdf')).toBe("badname.pdf");
    expect(sanitizeAttachmentFileName(".pdf")).toBe("pdf");
  });
});

describe("validateEmailInlineImage", () => {
  const JPEG = Buffer.concat([Buffer.from([0xff, 0xd8, 0xff, 0xe0]), Buffer.alloc(50, 1)]);
  const GIF = Buffer.concat([Buffer.from("GIF89a"), Buffer.alloc(50, 1)]);

  it("accepts png, jpg and gif by content and reports the real type", () => {
    expect(validateEmailInlineImage(file("a.png", PNG))).toMatchObject({ ext: "png", mime_type: "image/png" });
    expect(validateEmailInlineImage(file("photo.jpeg", JPEG))).toMatchObject({ ext: "jpg", mime_type: "image/jpeg" });
    expect(validateEmailInlineImage(file("anim.gif", GIF))).toMatchObject({ ext: "gif", mime_type: "image/gif" });
  });

  it("accepts a pasted image with no useful name", () => {
    expect(validateEmailInlineImage(file("blob", PNG)).ext).toBe("png");
  });

  it("rejects non-images, SVG and mismatched names", () => {
    expect(() => validateEmailInlineImage(file("a.png", PDF))).toThrow(BadRequestException);
    expect(() => validateEmailInlineImage(file("a.svg", "<svg onload=alert(1)></svg>"))).toThrow(BadRequestException);
    expect(() => validateEmailInlineImage(file("a.jpg", PNG))).toThrow(BadRequestException);
  });

  it("rejects empty, missing and oversized files", () => {
    expect(() => validateEmailInlineImage(undefined)).toThrow(BadRequestException);
    expect(() => validateEmailInlineImage(file("a.png", Buffer.alloc(0)))).toThrow(BadRequestException);
    const big = Buffer.concat([PNG, Buffer.alloc(5 * 1024 * 1024, 1)]);
    expect(() => validateEmailInlineImage(file("a.png", big))).toThrow(/5 MB/);
  });
});
