#!/bin/bash

# Script to run subscription seeder
echo "🌱 Running subscription seeder..."

# Check if .env file exists
if [ ! -f .env ]; then
    echo "❌ .env file not found. Please create one based on ENV_EXAMPLE.md"
    exit 1
fi

# Run the subscription seeder
npx ts-node src/database/seeders/subscription-seeder.ts

echo "✅ Subscription seeder completed!"
