import { Injectable, NestMiddleware } from "@nestjs/common";
import { Request, Response, NextFunction } from "express";

@Injectable()
export class PdfContentTypeMiddleware implements NestMiddleware {
  use(req: Request, res: Response, next: NextFunction) {
    // Check if the request is for a PDF file in the uploads/reports directory
    if (req.path.startsWith("/uploads/reports/") && req.path.endsWith(".pdf")) {
      // Set proper Content-Type header for PDF files
      res.setHeader("Content-Type", "application/pdf");
      res.setHeader(
        "Content-Disposition",
        `inline; filename="${req.path.split("/").pop()}"`
      );
    }
    next();
  }
}
