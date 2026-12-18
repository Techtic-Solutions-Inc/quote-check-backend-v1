import { Injectable } from "@nestjs/common";
import { SwaggerModule, DocumentBuilder } from "@nestjs/swagger";
import { INestApplication } from "@nestjs/common";

@Injectable()
export class SwaggerService {
  private swaggerDocument: any = null;

  generateSwaggerDocument(app: INestApplication): any {
    if (!this.swaggerDocument) {
      const config = new DocumentBuilder()
        .setTitle("Quote Check API")
        .setDescription("API documentation for Quote Check backend")
        .setVersion("1.0")
        .addBearerAuth()
        .build();

      this.swaggerDocument = SwaggerModule.createDocument(app, config);
    }
    return this.swaggerDocument;
  }

  getSwaggerJson(): any {
    return this.swaggerDocument;
  }
}
