import { Injectable, Logger } from "@nestjs/common";
import { InjectModel } from "@nestjs/mongoose";
import { Model } from "mongoose";
import { Migration, MigrationDocument } from "./migration.schema";
import { ConfigService } from "@nestjs/config";
import { MongoClient, Db } from "mongodb";

export interface MigrationFile {
  name: string;
  version: string;
  description: string;
  skip?: boolean; // Optional property to skip migration execution
  up: (db: Db) => Promise<void>;
  down: (db: Db) => Promise<void>;
}

@Injectable()
export class MigrationService {
  private readonly logger = new Logger(MigrationService.name);
  private db: Db;

  constructor(
    @InjectModel(Migration.name)
    private migrationModel: Model<MigrationDocument>,
    private configService: ConfigService
  ) {}

  async connect(): Promise<void> {
    try {
      const mongoUri = this.configService.get<string>("MONGODB_URI");
      if (!mongoUri) {
        throw new Error("MongoDB URI not found in environment variables");
      }

      const client = new MongoClient(mongoUri);
      await client.connect();
      this.db = client.db();
      this.logger.log("✅ Connected to MongoDB for migrations");
    } catch (error) {
      this.logger.error("❌ Failed to connect to MongoDB:", error);
      throw error;
    }
  }

  async getExecutedMigrations(): Promise<Migration[]> {
    return this.migrationModel.find({ executed: true }).sort({ version: 1 });
  }

  async getPendingMigrations(
    availableMigrations: MigrationFile[]
  ): Promise<MigrationFile[]> {
    const executedMigrations = await this.getExecutedMigrations();
    const executedNames = new Set(executedMigrations.map((m) => m.name));

    return availableMigrations.filter(
      (migration) => !executedNames.has(migration.name) && !migration.skip
    );
  }

  async markMigrationAsExecuted(
    migration: MigrationFile,
    executionTimeMs: number,
    error?: string
  ): Promise<void> {
    const migrationRecord = new this.migrationModel({
      name: migration.name,
      version: migration.version,
      description: migration.description,
      executed: !error,
      executed_at: new Date(),
      execution_time_ms: executionTimeMs,
      error_message: error,
    });

    await migrationRecord.save();
  }

  async markMigrationAsRolledBack(migrationName: string): Promise<void> {
    await this.migrationModel.updateOne(
      { name: migrationName },
      {
        executed: false,
        executed_at: null,
        execution_time_ms: null,
        error_message: null,
      }
    );
  }

  async runMigration(migration: MigrationFile): Promise<void> {
    const startTime = Date.now();

    try {
      this.logger.log(`🔄 Running migration: ${migration.name}`);
      await migration.up(this.db);

      const executionTime = Date.now() - startTime;
      await this.markMigrationAsExecuted(migration, executionTime);

      this.logger.log(
        `✅ Migration completed: ${migration.name} (${executionTime}ms)`
      );
    } catch (error) {
      const executionTime = Date.now() - startTime;
      await this.markMigrationAsExecuted(
        migration,
        executionTime,
        error.message
      );

      this.logger.error(`❌ Migration failed: ${migration.name}`, error);
      throw error;
    }
  }

  async rollbackMigration(migration: MigrationFile): Promise<void> {
    const startTime = Date.now();

    try {
      this.logger.log(`🔄 Rolling back migration: ${migration.name}`);
      await migration.down(this.db);

      await this.markMigrationAsRolledBack(migration.name);

      const executionTime = Date.now() - startTime;
      this.logger.log(
        `✅ Migration rolled back: ${migration.name} (${executionTime}ms)`
      );
    } catch (error) {
      this.logger.error(
        `❌ Migration rollback failed: ${migration.name}`,
        error
      );
      throw error;
    }
  }

  async getMigrationStatus(): Promise<{
    total: number;
    executed: number;
    pending: number;
    failed: number;
  }> {
    const total = await this.migrationModel.countDocuments();
    const executed = await this.migrationModel.countDocuments({
      executed: true,
    });
    const failed = await this.migrationModel.countDocuments({
      executed: false,
      error_message: { $exists: true, $ne: null },
    });
    const pending = total - executed;

    return { total, executed, pending, failed };
  }

  async listMigrations(): Promise<Migration[]> {
    return this.migrationModel.find().sort({ version: 1 });
  }
}
