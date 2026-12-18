#!/bin/bash

# Script to run only plan seeder
echo "🌱 Running plan seeder..."

# Check if .env file exists
if [ ! -f .env ]; then
    echo "❌ .env file not found. Please create one based on ENV_EXAMPLE.md"
    exit 1
fi

# Run the plan seeder
npx ts-node -e "
import { NestFactory } from '@nestjs/core';
import { PlanSeederService } from './src/database/seeders/plan-seeder.service';
import { SeedModule } from './src/database/seeders/seeder.module';

async function bootstrap() {
  const app = await NestFactory.createApplicationContext(SeedModule);
  
  try {
    const planSeeder = app.get(PlanSeederService);
    await planSeeder.seed();
    console.log('✅ Plan seeder completed');
  } catch (error) {
    console.error('❌ Plan seeding error:', error);
  } finally {
    await app.close();
  }
}

bootstrap();
"

echo "✅ Plan seeder completed!"
