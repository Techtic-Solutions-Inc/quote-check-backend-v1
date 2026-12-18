import { Injectable } from "@nestjs/common";
import { InjectModel } from "@nestjs/mongoose";
import { Model } from "mongoose";
import {
  FairnessScale,
  FairnessScaleDocument,
} from "../schemas/fairness-scale.schema";

@Injectable()
export class FairnessScaleSeederService {
  constructor(
    @InjectModel(FairnessScale.name)
    private readonly fairnessScaleModel: Model<FairnessScaleDocument>
  ) {}

  async seed(): Promise<void> {
    console.info("🌱 Seeding fairness scales...");

    try {
      const defaults: Array<Partial<FairnessScale>> = [
        {
          min_percentage: 90,
          max_percentage: 100,
          label: "Excellent Deal",
          color_code: "green",
          sort_order: 1,
        },
        {
          min_percentage: 70,
          max_percentage: 89,
          label: "Fair Price",
          color_code: "blue",
          sort_order: 2,
        },
        {
          min_percentage: 50,
          max_percentage: 69,
          label: "Slightly Overpriced",
          color_code: "yellow",
          sort_order: 3,
        },
        {
          min_percentage: 30,
          max_percentage: 49,
          label: "Overpriced",
          color_code: "orange",
          sort_order: 4,
        },
        {
          min_percentage: 0,
          max_percentage: 29,
          label: "Very Overpriced",
          color_code: "red",
          sort_order: 5,
        },
      ];

      let created = 0;
      let updated = 0;

      for (const item of defaults) {
        const res = await this.fairnessScaleModel.updateOne(
          { label: item.label },
          { $set: item, $setOnInsert: { is_active: true } },
          { upsert: true }
        );

        if ((res as any).upserted) {
          created++;
        } else if ((res as any).modifiedCount > 0) {
          updated++;
        }
      }

      console.info(
        `✅ Fairness scales ready: ${created} created, ${updated} updated`
      );
    } catch (error) {
      console.error("❌ Error seeding fairness scales:", error);
      throw error;
    }
  }
}
