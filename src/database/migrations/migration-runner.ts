import { NestFactory } from "@nestjs/core";
import { Logger } from "@nestjs/common";
import { AppModule } from "../../app.module";
import { MigrationService, MigrationFile } from "./migration.service";
import { ConfigService } from "@nestjs/config";
import * as path from "path";
import * as fs from "fs";

class MigrationRunner {
  private readonly logger = new Logger(MigrationRunner.name);
  private migrationService: MigrationService;

  async initialize(): Promise<void> {
    try {
      const app = await NestFactory.createApplicationContext(AppModule);
      this.migrationService = app.get(MigrationService);
      await this.migrationService.connect();
      this.logger.log("✅ Migration runner initialized");
    } catch (error) {
      this.logger.error("❌ Failed to initialize migration runner:", error);
      throw error;
    }
  }

  private loadMigrationFiles(): MigrationFile[] {
    const migrationsDir = path.join(__dirname, "files");

    if (!fs.existsSync(migrationsDir)) {
      this.logger.warn("⚠️ Migrations directory not found, creating it...");
      fs.mkdirSync(migrationsDir, { recursive: true });
      return [];
    }

    const files = fs
      .readdirSync(migrationsDir)
      .filter((file) => file.endsWith(".ts") && file !== "index.ts")
      .sort();

    const migrations: MigrationFile[] = [];

    for (const file of files) {
      try {
        const filePath = path.join(migrationsDir, file);
        const migration = require(filePath).default;

        if (this.isValidMigration(migration)) {
          migrations.push(migration);
          if (migration.skip) {
            this.logger.log(
              `⏭️ Skipped migration: ${migration.name} (marked as skip: true)`
            );
          } else {
            this.logger.log(`📁 Loaded migration: ${migration.name}`);
          }
        } else {
          this.logger.warn(`⚠️ Invalid migration file: ${file}`);
        }
      } catch (error) {
        this.logger.error(`❌ Failed to load migration file ${file}:`, error);
      }
    }

    return migrations;
  }

  private isValidMigration(migration: any): migration is MigrationFile {
    return (
      migration &&
      typeof migration.name === "string" &&
      typeof migration.version === "string" &&
      typeof migration.description === "string" &&
      typeof migration.up === "function" &&
      typeof migration.down === "function"
    );
  }

  async runMigrations(): Promise<void> {
    try {
      await this.initialize();

      const availableMigrations = this.loadMigrationFiles();
      const pendingMigrations =
        await this.migrationService.getPendingMigrations(availableMigrations);

      if (pendingMigrations.length === 0) {
        this.logger.log("✅ No pending migrations found");
        return;
      }

      this.logger.log(
        `🔄 Found ${pendingMigrations.length} pending migrations`
      );

      for (const migration of pendingMigrations) {
        await this.migrationService.runMigration(migration);
      }

      this.logger.log("✅ All migrations completed successfully");
    } catch (error) {
      this.logger.error("❌ Migration process failed:", error);
      process.exit(1);
    }
  }

  async rollbackMigration(migrationName: string): Promise<void> {
    try {
      await this.initialize();

      const availableMigrations = this.loadMigrationFiles();
      const migration = availableMigrations.find(
        (m) => m.name === migrationName
      );

      if (!migration) {
        throw new Error(`Migration not found: ${migrationName}`);
      }

      await this.migrationService.rollbackMigration(migration);
      this.logger.log(`✅ Migration ${migrationName} rolled back successfully`);
    } catch (error) {
      this.logger.error(
        `❌ Failed to rollback migration ${migrationName}:`,
        error
      );
      process.exit(1);
    }
  }

  async showStatus(): Promise<void> {
    try {
      await this.initialize();

      const status = await this.migrationService.getMigrationStatus();
      const migrations = await this.migrationService.listMigrations();

      console.log("\n📊 Migration Status:");
      console.log(`Total migrations: ${status.total}`);
      console.log(`Executed: ${status.executed}`);
      console.log(`Pending: ${status.pending}`);
      console.log(`Failed: ${status.failed}`);

      if (migrations.length > 0) {
        console.log("\n📋 Migration History:");
        console.log(
          "┌─────────────────────────────────────────────────────────────────┐"
        );
        console.log(
          "│ Name                    │ Version │ Status    │ Executed At      │"
        );
        console.log(
          "├─────────────────────────────────────────────────────────────────┤"
        );

        migrations.forEach((migration) => {
          const status = migration.executed
            ? migration.error_message
              ? "❌ Failed"
              : "✅ Success"
            : "⏳ Pending";
          const executedAt = migration.executed_at
            ? migration.executed_at.toISOString().split("T")[0]
            : "N/A";

          console.log(
            `│ ${migration.name.padEnd(23)} │ ${migration.version.padEnd(7)} │ ${status.padEnd(9)} │ ${executedAt.padEnd(15)} │`
          );
        });

        console.log(
          "└─────────────────────────────────────────────────────────────────┘"
        );
      }
    } catch (error) {
      this.logger.error("❌ Failed to show migration status:", error);
      process.exit(1);
    }
  }

  async createMigration(name: string, description: string): Promise<void> {
    try {
      const timestamp = new Date()
        .toISOString()
        .replace(/[:.]/g, "-")
        .slice(0, 19);
      const version = `${timestamp}`;
      const fileName = `${version}_${name}.ts`;

      const migrationsDir = path.join(__dirname, "files");
      if (!fs.existsSync(migrationsDir)) {
        fs.mkdirSync(migrationsDir, { recursive: true });
      }

      const template = this.getMigrationTemplate(name, version, description);
      const filePath = path.join(migrationsDir, fileName);

      fs.writeFileSync(filePath, template);

      this.logger.log(`✅ Created migration file: ${fileName}`);
      this.logger.log(`📁 Location: ${filePath}`);
    } catch (error) {
      this.logger.error("❌ Failed to create migration:", error);
      process.exit(1);
    }
  }

  private getMigrationTemplate(
    name: string,
    version: string,
    description: string
  ): string {
    return `import { MigrationFile } from "../migration.service";

const migration: MigrationFile = {
  name: "${name}",
  version: "${version}",
  description: "${description}",
  
  async up(db) {
    // Write your migration logic here
    // Example:
    // await db.collection('users').updateMany({}, { $set: { new_field: 'default_value' } });
    
    console.log("Running migration: ${name}");
  },
  
  async down(db) {
    // Write your rollback logic here
    // Example:
    // await db.collection('users').updateMany({}, { $unset: { new_field: 1 } });
    
    console.log("Rolling back migration: ${name}");
  }
};

export default migration;
`;
  }
}

// CLI interface
async function main() {
  const args = process.argv.slice(2);
  const command = args[0];
  const runner = new MigrationRunner();

  switch (command) {
    case "run":
      await runner.runMigrations();
      break;

    case "rollback":
      const migrationName = args[1];
      if (!migrationName) {
        console.error("❌ Migration name is required for rollback");
        console.log("Usage: npm run migration:rollback <migration-name>");
        process.exit(1);
      }
      await runner.rollbackMigration(migrationName);
      break;

    case "status":
      await runner.showStatus();
      break;

    case "create":
      const name = args[1];
      const description = args[2] || "No description provided";
      if (!name) {
        console.error("❌ Migration name is required");
        console.log(
          "Usage: npm run migration:create <migration-name> [description]"
        );
        process.exit(1);
      }
      await runner.createMigration(name, description);
      break;

    default:
      console.log("📋 Available commands:");
      console.log("  run     - Run all pending migrations");
      console.log("  rollback <name> - Rollback a specific migration");
      console.log("  status  - Show migration status");
      console.log(
        "  create <name> [description] - Create a new migration file"
      );
      console.log("\nUsage: npm run migration <command> [options]");
      break;
  }

  process.exit(0);
}

if (require.main === module) {
  main().catch((error) => {
    console.error("❌ Migration runner failed:", error);
    process.exit(1);
  });
}
