import { Controller, Get } from "@nestjs/common";
import { ApiTags, ApiOperation, ApiResponse } from "@nestjs/swagger";
import { AppService } from "./app.service";
import { SwaggerService } from "./common/services/swagger.service";

@ApiTags("Health")
@Controller()
export class AppController {
  constructor(
    private readonly appService: AppService,
    private readonly swaggerService: SwaggerService
  ) {}

  @Get()
  getHello(): string {
    return this.appService.getHello();
  }

  @Get("health")
  @ApiOperation({ summary: "Health check endpoint" })
  @ApiResponse({ status: 200, description: "API is healthy" })
  getHealth() {
    return { status: "ok from quote-check-backend-4545" };
  }

  @Get("swagger-json")
  @ApiOperation({ summary: "Get Swagger documentation as JSON" })
  @ApiResponse({ status: 200, description: "Swagger JSON documentation" })
  getSwaggerJson() {
    return this.swaggerService.getSwaggerJson();
  }
}
