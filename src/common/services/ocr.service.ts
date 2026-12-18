import { Injectable, Logger, BadRequestException } from "@nestjs/common";
import { ConfigService } from "@nestjs/config";
import * as Tesseract from "tesseract.js";
import * as pdfParse from "pdf-parse";
import axios from "axios";
import * as puppeteer from "puppeteer";
import * as fs from "fs";

@Injectable()
export class OcrService {
  private readonly logger = new Logger(OcrService.name);

  constructor(private readonly configService: ConfigService) {}

  /**
   * Extract text from a file URL (PDF or image)
   * @param fileUrl - The URL of the file to process
   * @returns Promise with extracted text and confidence score
   */
  async extractTextFromFile(fileUrl: string): Promise<{
    text: string;
    confidence: number;
    fileType: string;
  }> {
    try {
      this.logger.log(`Starting text extraction from: ${fileUrl}`);

      // Download the file
      const fileBuffer = await this.downloadFile(fileUrl);

      // Validate file size (suspiciously small files < 100 bytes are likely corrupted)
      if (fileBuffer.length < 100) {
        throw new BadRequestException(
          `File is too small (${fileBuffer.length} bytes) and appears to be corrupted or empty.`
        );
      }

      const fileType = this.detectFileType(fileUrl, fileBuffer);

      let result: { text: string; confidence: number };

      if (fileType === "pdf") {
        result = await this.extractTextFromPdf(fileBuffer);
      } else if (this.isImageType(fileType)) {
        result = await this.extractTextFromImage(fileBuffer);
      } else {
        throw new BadRequestException(
          `Unsupported file type: ${fileType}. Only PDF and image files are supported.`
        );
      }

      // Validate that we got some text
      if (!result.text || result.text.trim().length === 0) {
        throw new BadRequestException(
          `No text could be extracted from the file. The file may be blank, corrupted, or a scanned image that needs to be converted to PNG/JPG format.`
        );
      }

      this.logger.log(
        `Text extraction completed. Confidence: ${result.confidence}%, Text length: ${result.text.length}`
      );

      return {
        text: result.text,
        confidence: result.confidence,
        fileType,
      };
    } catch (error) {
      this.logger.error(`Error extracting text from file: ${error.message}`);
      throw new BadRequestException(
        `Failed to extract text from file: ${error.message}`
      );
    }
  }

  /**
   * Download file from URL
   */
  private async downloadFile(url: string): Promise<Buffer> {
    try {
      this.logger.log(`Starting download from: ${url}`);

      const response = await axios.get(url, {
        responseType: "arraybuffer",
        timeout: 120000, // 2 minutes timeout for large files
        maxContentLength: 50 * 1024 * 1024, // 50MB max file size
        headers: {
          "User-Agent": "QuoteCheck-FileProcessor/1.0",
        },
        // Add retry logic
        validateStatus: (status) => status < 500, // Don't throw for 4xx errors
      });

      if (response.status >= 400) {
        throw new Error(`HTTP ${response.status}: ${response.statusText}`);
      }

      const buffer = Buffer.from(response.data);
      this.logger.log(`Download completed. File size: ${buffer.length} bytes`);

      return buffer;
    } catch (error) {
      this.logger.error(`Error downloading file: ${error.message}`);

      if (error.code === "ECONNABORTED") {
        throw new BadRequestException(
          `File download timeout. The file may be too large or the server is slow. Please try again or contact support.`
        );
      } else if (error.response?.status === 404) {
        throw new BadRequestException(
          `File not found. The file may have been deleted or moved.`
        );
      } else if (error.response?.status === 403) {
        throw new BadRequestException(
          `Access denied. The file may be private or the URL is invalid.`
        );
      } else {
        throw new BadRequestException(
          `Failed to download file: ${error.message}`
        );
      }
    }
  }

  /**
   * Detect file type from URL and buffer
   */
  private detectFileType(url: string, buffer: Buffer): string {
    // Check URL extension first
    const urlExtension = url.split(".").pop()?.toLowerCase();

    // Check file signature (magic numbers)
    if (buffer.length >= 4) {
      const signature = buffer.subarray(0, 4);

      // PDF signature
      if (signature.toString() === "%PDF") {
        return "pdf";
      }

      // Image signatures
      if (signature[0] === 0xff && signature[1] === 0xd8) {
        return "jpg";
      }
      if (
        signature[0] === 0x89 &&
        signature[1] === 0x50 &&
        signature[2] === 0x4e &&
        signature[3] === 0x47
      ) {
        return "png";
      }
      if (
        signature[0] === 0x47 &&
        signature[1] === 0x49 &&
        signature[2] === 0x46
      ) {
        return "gif";
      }
    }

    // Fallback to URL extension
    if (urlExtension === "pdf") return "pdf";
    if (["jpg", "jpeg"].includes(urlExtension || "")) return "jpg";
    if (urlExtension === "png") return "png";
    if (urlExtension === "gif") return "gif";

    throw new BadRequestException("Unable to determine file type");
  }

  /**
   * Check if file type is an image
   */
  private isImageType(fileType: string): boolean {
    return ["jpg", "jpeg", "png", "gif"].includes(fileType);
  }

  /**
   * Extract text from PDF with multiple fallback strategies for robust parsing
   */
  private async extractTextFromPdf(buffer: Buffer): Promise<{
    text: string;
    confidence: number;
  }> {
    // Strategy 1: Try standard parsing
    try {
      this.logger.log(`Attempting standard PDF text extraction...`);
      const data = await pdfParse(buffer, {
        max: 0, // No page limit
      });

      if (data.text && data.text.trim().length > 0) {
        this.logger.log(
          `Standard PDF extraction successful. Pages: ${data.numpages}, Text length: ${data.text.length}`
        );
        return {
          text: data.text || "",
          confidence: 95,
        };
      } else {
        this.logger.warn(`PDF has no extractable text.`);
      }
    } catch (standardError) {
      this.logger.warn(
        `Standard PDF extraction failed: ${standardError.message}`
      );

      // Strategy 2: Try with error recovery options
      try {
        this.logger.log(
          `Attempting PDF extraction with error recovery mode...`
        );
        const data = await pdfParse(buffer, {
          max: 0,
          // Custom render function to handle errors gracefully
          pagerender: (pageData) => {
            return pageData
              .getTextContent()
              .then((textContent) => {
                return textContent.items.map((item: any) => item.str).join(" ");
              })
              .catch((err) => {
                this.logger.warn(`Error rendering page: ${err.message}`);
                return ""; // Return empty string on error
              });
          },
        });

        if (data.text && data.text.trim().length > 0) {
          this.logger.log(
            `Error recovery PDF extraction successful. Text length: ${data.text.length}`
          );
          return {
            text: data.text || "",
            confidence: 90, // Slightly lower confidence due to error recovery
          };
        }
      } catch (recoveryError) {
        this.logger.error(
          `Error recovery PDF extraction failed: ${recoveryError.message}`
        );
      }

      // Strategy 3: Try parsing with lenient mode (ignore structural errors)
      try {
        this.logger.log(
          `Attempting lenient PDF extraction (ignoring structural errors)...`
        );

        // Simple text extraction by reading buffer directly
        const bufferText = buffer.toString(
          "utf-8",
          0,
          Math.min(buffer.length, 100000)
        );
        const textMatches = bufferText.match(/\(([^)]+)\)/g);

        if (textMatches && textMatches.length > 0) {
          const extractedText = textMatches
            .map((match) => match.replace(/[()]/g, ""))
            .filter(
              (text) => text.trim().length > 0 && !/^[0-9\s]+$/.test(text)
            )
            .join(" ");

          if (extractedText && extractedText.trim().length > 50) {
            this.logger.log(
              `Lenient extraction successful. Text length: ${extractedText.length}`
            );
            return {
              text: extractedText,
              confidence: 75, // Lower confidence for lenient extraction
            };
          }
        }
      } catch (lenientError) {
        this.logger.error(
          `Lenient PDF extraction failed: ${lenientError.message}`
        );
      }
    }

    // Strategy 4: Convert PDF to images and use OCR (for scanned PDFs or image-based PDFs)
    try {
      this.logger.log(
        `Attempting PDF-to-image conversion with OCR fallback...`
      );
      const ocrResult = await this.extractTextFromPdfUsingOcr(buffer);
      if (ocrResult && ocrResult.text && ocrResult.text.trim().length > 0) {
        this.logger.log(
          `PDF OCR extraction successful. Text length: ${ocrResult.text.length}`
        );
        return {
          text: ocrResult.text,
          confidence: ocrResult.confidence,
        };
      }
    } catch (ocrError) {
      this.logger.error(`PDF OCR extraction failed: ${ocrError.message}`);
    }

    // All strategies failed
    throw new BadRequestException(
      `Unable to extract text from this PDF. The file may have structural issues. ` +
        `Please try converting it to PNG/JPG format for OCR processing, or ` +
        `re-save the PDF using a different PDF tool (Adobe Reader, browser print-to-PDF, etc.).`
    );
  }

  /**
   * Extract text from image using Tesseract OCR (optimized for speed)
   */
  private async extractTextFromImage(buffer: Buffer): Promise<{
    text: string;
    confidence: number;
  }> {
    try {
      // Validate image buffer
      if (buffer.length < 100) {
        throw new BadRequestException(
          `Image file is too small (${buffer.length} bytes) and appears to be corrupted or empty.`
        );
      }

      // Use optimized settings for faster processing
      const worker = await Tesseract.createWorker("eng", 1, {
        logger: (m) => {
          if (m.status === "recognizing text") {
            this.logger.debug(`OCR Progress: ${Math.round(m.progress * 100)}%`);
          }
        },
      });

      // Set parameters for faster processing
      await worker.setParameters({
        tessedit_pageseg_mode: Tesseract.PSM.SPARSE_TEXT,
        tessedit_ocr_engine_mode: Tesseract.OEM.LSTM_ONLY,
      });

      // Use faster recognition
      const {
        data: { text, confidence },
      } = await worker.recognize(buffer);

      await worker.terminate();

      return {
        text: text || "",
        confidence: confidence || 0,
      };
    } catch (error) {
      this.logger.error(`Error performing OCR: ${error.message}`);
      throw new BadRequestException(`Failed to perform OCR: ${error.message}`);
    }
  }

  /**
   * Validate file URL and type
   */
  validateFileUrl(fileUrl: string): boolean {
    try {
      const url = new URL(fileUrl);

      // Check if it's a valid HTTP/HTTPS URL
      if (!["http:", "https:"].includes(url.protocol)) {
        return false;
      }

      // Check file extension
      const extension = url.pathname.split(".").pop()?.toLowerCase();
      const allowedExtensions = ["pdf", "jpg", "jpeg", "png", "gif"];

      return allowedExtensions.includes(extension || "");
    } catch {
      return false;
    }
  }

  /**
   * Check if file URL is accessible (HEAD request)
   */
  async checkFileAccessibility(fileUrl: string): Promise<{
    accessible: boolean;
    contentLength?: number;
    contentType?: string;
    error?: string;
  }> {
    try {
      this.logger.log(`Checking file accessibility: ${fileUrl}`);

      const response = await axios.head(fileUrl, {
        timeout: 10000, // 10 seconds for HEAD request
        headers: {
          "User-Agent": "QuoteCheck-FileProcessor/1.0",
        },
        validateStatus: (status) => status < 500,
      });

      if (response.status >= 400) {
        return {
          accessible: false,
          error: `HTTP ${response.status}: ${response.statusText}`,
        };
      }

      const contentLength = response.headers["content-length"];
      const contentType = response.headers["content-type"];

      // Check file size
      if (contentLength && parseInt(contentLength) > 50 * 1024 * 1024) {
        return {
          accessible: false,
          error: `File too large: ${Math.round(parseInt(contentLength) / (1024 * 1024))}MB (max 50MB)`,
        };
      }

      // Warn about suspiciously small files
      if (contentLength && parseInt(contentLength) < 1000) {
        this.logger.warn(
          `File is very small (${contentLength} bytes). May be corrupted or incomplete.`
        );
      }

      this.logger.log(
        `File is accessible. Size: ${contentLength ? Math.round(parseInt(contentLength) / 1024) + "KB" : "unknown"}`
      );

      return {
        accessible: true,
        contentLength: contentLength ? parseInt(contentLength) : undefined,
        contentType,
      };
    } catch (error) {
      this.logger.error(`Error checking file accessibility: ${error.message}`);
      return {
        accessible: false,
        error: error.message,
      };
    }
  }

  /**
   * Convert PDF pages to images and run OCR on each page
   */
  private async extractTextFromPdfUsingOcr(
    buffer: Buffer
  ): Promise<{ text: string; confidence: number }> {
    const maxPagesForOcr =
      this.configService.get<number>("OCR_PDF_OCR_MAX_PAGES") ?? 5;
    const renderScale =
      this.configService.get<number>("OCR_PDF_RENDER_SCALE") ?? 2;

    const images = await this.renderPdfPagesToImages(
      buffer,
      maxPagesForOcr,
      renderScale
    );

    if (!images.length) {
      return { text: "", confidence: 0 };
    }

    let combinedText = "";
    const confidences: number[] = [];

    for (const imageBuffer of images) {
      const result = await this.extractTextFromImage(imageBuffer);
      if (result.text && result.text.trim().length > 0) {
        combinedText +=
          (combinedText.length ? "\n\n" : "") + result.text.trim();
        confidences.push(result.confidence);
      }
    }

    if (!combinedText.trim()) {
      return { text: "", confidence: 0 };
    }

    const avgConfidence =
      confidences.length > 0
        ? Math.round(
            confidences.reduce((sum, c) => sum + c, 0) / confidences.length
          )
        : 0;

    return {
      text: combinedText,
      confidence: avgConfidence || 65,
    };
  }

  /**
   * Render the first N pages of a PDF buffer to PNG images using headless Chrome
   */
  private async renderPdfPagesToImages(
    pdfBuffer: Buffer,
    maxPages: number,
    scale: number
  ): Promise<Buffer[]> {
    let browser: puppeteer.Browser | null = null;

    try {
      const pdfJsAssets = this.getPdfJsAssets();

      // browser = await puppeteer.launch({
      //   headless: true,
      //   args: [
      //     "--no-sandbox",
      //     "--disable-setuid-sandbox",
      //     "--disable-dev-shm-usage",
      //   ],
      // });

      browser = await puppeteer.launch({
        executablePath: "/snap/bin/google-chrome",
        headless: true,
        args: [
          "--no-sandbox",
          "--disable-setuid-sandbox",
          "--disable-dev-shm-usage",
          "--disable-gpu",
          "--disable-software-rasterizer",
        ],
      });

      const page = await browser.newPage();
      await page.goto("about:blank");

      await page.addScriptTag({
        path: pdfJsAssets.mainPath,
      });

      const workerSrc = await page.evaluate((workerSource) => {
        const blob = new Blob([workerSource], {
          type: "application/javascript",
        });
        const blobUrl = URL.createObjectURL(blob);
        (window as any).pdfjsLib.GlobalWorkerOptions.workerSrc = blobUrl;
        return blobUrl;
      }, pdfJsAssets.workerSource);

      const base64Pdf = pdfBuffer.toString("base64");

      const dataUrls: string[] = await page.evaluate(
        async ({ pdfBase64, maxPagesToRender, renderScale, workerSrc: ws }) => {
          const pdfjsLib = (window as any).pdfjsLib;
          if (!pdfjsLib) {
            throw new Error("pdfjsLib failed to load in headless browser");
          }

          if (ws) {
            pdfjsLib.GlobalWorkerOptions.workerSrc = ws;
          }

          const atobFn = (window as any).atob;
          const binaryString = atobFn(pdfBase64);
          const len = binaryString.length;
          const uint8Array = new Uint8Array(len);
          for (let i = 0; i < len; i++) {
            uint8Array[i] = binaryString.charCodeAt(i);
          }

          const loadingTask = pdfjsLib.getDocument({ data: uint8Array });
          const pdf = await loadingTask.promise;

          const totalPages = Math.min(pdf.numPages, maxPagesToRender);
          const images: string[] = [];

          for (let pageNumber = 1; pageNumber <= totalPages; pageNumber++) {
            const pdfPage = await pdf.getPage(pageNumber);
            const viewport = pdfPage.getViewport({ scale: renderScale });

            const doc = (window as any).document;
            const canvas = doc.createElement("canvas");
            const context = canvas.getContext("2d");
            if (!context) {
              throw new Error(
                "Unable to acquire 2D canvas context for PDF page"
              );
            }
            canvas.width = viewport.width;
            canvas.height = viewport.height;

            await pdfPage.render({
              canvasContext: context,
              viewport,
            }).promise;

            images.push(canvas.toDataURL("image/png"));
          }

          return images;
        },
        {
          pdfBase64: base64Pdf,
          maxPagesToRender: maxPages,
          renderScale: scale,
          workerSrc,
        }
      );

      await page.close();

      return dataUrls.map((dataUrl) => this.dataUrlToBuffer(dataUrl));
    } catch (error) {
      this.logger.error(
        `Error converting PDF pages to images: ${error.message}`
      );
      return [];
    } finally {
      if (browser) {
        await browser.close();
      }
    }
  }

  /**
   * Convert data URL string to Buffer
   */
  private dataUrlToBuffer(dataUrl: string): Buffer {
    const matches = dataUrl.match(/^data:(.+);base64,(.+)$/);
    if (!matches) {
      throw new Error("Invalid data URL provided");
    }

    return Buffer.from(matches[2], "base64");
  }

  /**
   * Resolve local pdf.js assets for headless rendering
   */
  private getPdfJsAssets(): { mainPath: string; workerSource: string } {
    const mainPath = require.resolve("pdfjs-dist/build/pdf.min.js");
    const workerPath = require.resolve("pdfjs-dist/build/pdf.worker.min.js");
    const workerSource = fs.readFileSync(workerPath, "utf-8");
    return { mainPath, workerSource };
  }
}
