import { Injectable, Logger, HttpException, HttpStatus } from "@nestjs/common";
import { ConfigService } from "@nestjs/config";
import axios from "axios";
import {
  ServiceCategoryEnum,
  normalizeServiceCategory,
} from "../constants/service-categories.constant";

export interface GooglePlaceResult {
  place_id: string;
  name: string;
  formatted_address: string;
  geometry: {
    location: {
      lat: number;
      lng: number;
    };
  };
  rating?: number;
  user_ratings_total?: number;
  formatted_phone_number?: string;
  website?: string;
  types: string[];
}

export interface NearbyVendor {
  place_id: string;
  business_name: string;
  address: string;
  zip_code: string;
  latitude: number;
  longitude: number;
  distance?: number; // in miles
  rating?: number;
  total_reviews?: number;
  phone?: string;
  website?: string;
  service_categories: string[];
}

@Injectable()
export class GoogleMapsService {
  private readonly logger = new Logger(GoogleMapsService.name);
  private readonly apiKey: string;
  private readonly baseUrl = "https://maps.googleapis.com/maps/api";

  constructor(private configService: ConfigService) {
    this.apiKey = this.configService.get<string>("GOOGLE_MAPS_API_KEY");
    if (!this.apiKey) {
      this.logger.warn(
        "GOOGLE_MAPS_API_KEY not found in environment variables",
      );
    }
  }

  private buildAddressCandidates(trimmed: string): string[] {
    const candidates = new Set<string>([trimmed]);

    const cityStateMatch = trimmed.match(/^(.+?)\s+([A-Za-z]{2})$/);
    if (cityStateMatch) {
      candidates.add(
        `${cityStateMatch[1].trim()}, ${cityStateMatch[2].toUpperCase()}`,
      );
    }

    if (/^\d{5}$/.test(trimmed)) {
      candidates.add(`${trimmed}, USA`);
    }

    if (/^\d{6}$/.test(trimmed)) {
      candidates.add(`${trimmed}, India`);
    }

    return Array.from(candidates);
  }

  /**
   * Get coordinates (latitude, longitude) from zip code or location string
   */
  async getCoordinatesFromZipCode(
    zipCode: string,
  ): Promise<{ lat: number; lng: number }> {
    try {
      if (!this.apiKey) {
        throw new HttpException(
          "Google Maps API key not configured. Please add GOOGLE_MAPS_API_KEY to environment variables.",
          HttpStatus.SERVICE_UNAVAILABLE,
        );
      }

      const trimmed = zipCode?.trim();
      if (!trimmed) {
        throw new HttpException(
          "Zip code or address is required for geocoding.",
          HttpStatus.BAD_REQUEST,
        );
      }

      const url = `${this.baseUrl}/geocode/json`;

      for (const address of this.buildAddressCandidates(trimmed)) {
        const response = await axios.get(url, {
          params: {
            address,
            key: this.apiKey,
          },
        });

        if (
          response.data.status === "OK" &&
          response.data.results &&
          response.data.results.length > 0
        ) {
          const location = response.data.results[0].geometry.location;
          return { lat: location.lat, lng: location.lng };
        }

        this.logger.warn(
          `Google Maps Geocoding API returned status: ${response.data.status} for address: ${address}`,
        );

        if (response.data.error_message) {
          this.logger.warn(
            `Google Maps API error: ${response.data.error_message}`,
          );
        }
      }

      throw new HttpException(
        `Unable to geocode location: ${trimmed}. Google Maps API could not resolve the address.`,
        HttpStatus.BAD_REQUEST,
      );
    } catch (error) {
      if (error instanceof HttpException) {
        throw error;
      }

      this.logger.error(
        `Error getting coordinates for zip code ${zipCode}: ${error.message}`,
      );
      throw new HttpException(
        `Failed to connect to Google Maps API: ${error.message}`,
        HttpStatus.SERVICE_UNAVAILABLE,
      );
    }
  }

  /**
   * Search for nearby vendors based on service category and location
   */
  async findNearbyVendors(
    zipCode: string,
    serviceCategory: string,
    limit: number = 3,
  ): Promise<NearbyVendor[]> {
    try {
      if (!this.apiKey) {
        throw new HttpException(
          "Google Maps API key not configured",
          HttpStatus.SERVICE_UNAVAILABLE,
        );
      }

      // Get coordinates from zip code
      const coordinates = await this.getCoordinatesFromZipCode(zipCode);

      // Map service category to Google Places search query
      const searchQuery = this.mapServiceCategoryToSearchQuery(serviceCategory);

      // Search for nearby places
      const url = `${this.baseUrl}/place/nearbysearch/json`;
      const response = await axios.get(url, {
        params: {
          location: `${coordinates.lat},${coordinates.lng}`,
          radius: 50000, // 50km radius (~31 miles)
          keyword: searchQuery,
          key: this.apiKey,
        },
      });

      if (
        response.data.status !== "OK" &&
        response.data.status !== "ZERO_RESULTS"
      ) {
        this.logger.error(
          `Google Places API error: ${response.data.status} - ${response.data.error_message}`,
        );
        throw new HttpException(
          "Error fetching vendors from Google Maps",
          HttpStatus.INTERNAL_SERVER_ERROR,
        );
      }

      if (
        response.data.status === "ZERO_RESULTS" ||
        !response.data.results ||
        response.data.results.length === 0
      ) {
        this.logger.log(
          `No vendors found for category ${serviceCategory} near ${zipCode}`,
        );
        return [];
      }

      // Process and enrich results
      const vendors: NearbyVendor[] = [];
      const results = response.data.results.slice(0, limit);

      for (const place of results) {
        try {
          // Get detailed place information
          const details = await this.getPlaceDetails(place.place_id);

          // Calculate distance from customer location
          const distance = this.calculateDistance(
            coordinates.lat,
            coordinates.lng,
            place.geometry.location.lat,
            place.geometry.location.lng,
          );

          // Extract zip code from address
          const extractedZipCode = this.extractZipCodeFromAddress(
            details.formatted_address,
          );

          vendors.push({
            place_id: place.place_id,
            business_name: place.name,
            address: details.formatted_address,
            zip_code: extractedZipCode || zipCode,
            latitude: place.geometry.location.lat,
            longitude: place.geometry.location.lng,
            distance: distance,
            rating: place.rating || 0,
            total_reviews: place.user_ratings_total || 0,
            phone: details.formatted_phone_number,
            website: details.website,
            service_categories: [serviceCategory],
          });
        } catch (error) {
          this.logger.error(
            `Error processing place ${place.place_id}: ${error.message}`,
          );
          // Continue with other vendors
        }
      }

      // Sort by distance (nearest first)
      vendors.sort((a, b) => (a.distance || 0) - (b.distance || 0));

      return vendors;
    } catch (error) {
      this.logger.error(`Error finding nearby vendors: ${error.message}`);
      throw error;
    }
  }

  /**
   * Get detailed information about a place
   */
  private async getPlaceDetails(placeId: string): Promise<GooglePlaceResult> {
    try {
      const url = `${this.baseUrl}/place/details/json`;
      const response = await axios.get(url, {
        params: {
          place_id: placeId,
          fields:
            "name,formatted_address,formatted_phone_number,website,rating,user_ratings_total,geometry",
          key: this.apiKey,
        },
      });

      if (response.data.status === "OK" && response.data.result) {
        return response.data.result;
      }

      throw new Error(`Unable to get place details for ${placeId}`);
    } catch (error) {
      this.logger.error(`Error getting place details: ${error.message}`);
      throw error;
    }
  }

  /**
   * Calculate distance between two coordinates (in miles) using Haversine formula
   */
  private calculateDistance(
    lat1: number,
    lon1: number,
    lat2: number,
    lon2: number,
  ): number {
    const R = 3959; // Radius of the Earth in miles
    const dLat = this.degreesToRadians(lat2 - lat1);
    const dLon = this.degreesToRadians(lon2 - lon1);

    const a =
      Math.sin(dLat / 2) * Math.sin(dLat / 2) +
      Math.cos(this.degreesToRadians(lat1)) *
        Math.cos(this.degreesToRadians(lat2)) *
        Math.sin(dLon / 2) *
        Math.sin(dLon / 2);

    const c = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
    const distance = R * c;

    return Math.round(distance * 10) / 10; // Round to 1 decimal place
  }

  /**
   * Convert degrees to radians
   */
  private degreesToRadians(degrees: number): number {
    return degrees * (Math.PI / 180);
  }

  /**
   * Extract zip code from formatted address
   */
  private extractZipCodeFromAddress(address: string): string | null {
    // Match US zip code pattern (5 digits or 5+4 digits)
    const zipCodeMatch = address.match(/\b\d{5}(?:-\d{4})?\b/);
    return zipCodeMatch ? zipCodeMatch[0] : null;
  }

  /**
   * Map internal service category to Google Places search query
   * Always normalizes to uppercase for consistent matching
   * Uses centralized ServiceCategoryEnum to avoid duplication
   */
  private mapServiceCategoryToSearchQuery(serviceCategory: string): string {
    const normalizedCategory = normalizeServiceCategory(serviceCategory);

    const categoryMap: { [key: string]: string } = {
      [ServiceCategoryEnum.APPLIANCE_REPAIR]: "appliance repair service",
      [ServiceCategoryEnum.ASBESTOS_ABATEMENT]: "asbestos abatement contractor",
      [ServiceCategoryEnum.AWNING]: "awning installer dealer",
      [ServiceCategoryEnum.BLINDS_SHADES]:
        "blinds shades window coverings installer",
      [ServiceCategoryEnum.BOILER_PRESSURE_SYSTEMS]: "boiler technician",
      [ServiceCategoryEnum.CARPENTRY]: "carpenter carpentry service",
      [ServiceCategoryEnum.CLEANING]: "cleaning service",
      [ServiceCategoryEnum.CONCRETE]: "concrete contractor",
      [ServiceCategoryEnum.DECK_CONSTRUCTION]: "deck builder deck construction",
      [ServiceCategoryEnum.DEMOLITION]: "demolition contractor",
      [ServiceCategoryEnum.DRYWALL]: "drywall contractor",
      [ServiceCategoryEnum.ELECTRICAL]: "electrician electrical service",
      [ServiceCategoryEnum.ELEVATOR]: "elevator installer",
      [ServiceCategoryEnum.FACTORY_RENOVATION]:
        "industrial contractor renovation",
      [ServiceCategoryEnum.FENCE_INSTALLATION]: "fence installation contractor",
      [ServiceCategoryEnum.FIRE_SPRINKLER_FIRE_PROTECTION]:
        "fire sprinkler protection contractor",
      [ServiceCategoryEnum.FLOORING]: "flooring installer flooring service",
      [ServiceCategoryEnum.GATE_GARAGE]: "garage door gate installation repair",
      [ServiceCategoryEnum.GAS_LINE_INSTALLATION]: "gas line installer",
      [ServiceCategoryEnum.GENERAL_CONTRACTOR]: "general contractor",
      [ServiceCategoryEnum.HANDYMAN]: "handyman service",
      [ServiceCategoryEnum.HVAC]: "hvac heating cooling service",
      [ServiceCategoryEnum.JANITORIAL_CLEANING_SERVICES]:
        "janitorial commercial cleaning service",
      [ServiceCategoryEnum.LANDSCAPING]:
        "landscaping lawn care tree service landscaper",
      [ServiceCategoryEnum.LOCKSMITH]: "locksmith",
      [ServiceCategoryEnum.LOW_VOLTAGE_ALARM_SECURITY_SYSTEMS]:
        "low voltage security alarm CCTV installer",
      [ServiceCategoryEnum.MASONRY]: "masonry contractor mason",
      [ServiceCategoryEnum.METAL_FABRICATOR]: "metal fabrication welder",
      [ServiceCategoryEnum.MOLD_INSPECTION]: "mold inspection testing",
      [ServiceCategoryEnum.MOVING_SERVICES]: "moving company movers",
      [ServiceCategoryEnum.OTHER]: "contractor service",
      [ServiceCategoryEnum.PAINTING]: "painter painting contractor",
      [ServiceCategoryEnum.PEST_CONTROL]: "pest control exterminator",
      [ServiceCategoryEnum.PLASTER]: "plaster contractor plastering",
      [ServiceCategoryEnum.PLUMBING]: "plumber plumbing service",
      [ServiceCategoryEnum.POOL_MAINTENANCE]: "pool service pool maintenance",
      [ServiceCategoryEnum.ROOFING]: "roofing contractor roofer",
      [ServiceCategoryEnum.SOLAR]: "solar panel installer",
      [ServiceCategoryEnum.STONE_MARBLE]: "stone marble fabricator installer",
      [ServiceCategoryEnum.STRUCTURAL_FRAMING_CONTRACTOR]:
        "structural framing contractor",
      [ServiceCategoryEnum.WATER_PROOFING]: "waterproofing contractor",
      [ServiceCategoryEnum.WATER_REMEDIATION]:
        "water damage restoration remediation",
      [ServiceCategoryEnum.WELL_SEPTIC_INSTALLATION]:
        "well septic installation contractor",
      [ServiceCategoryEnum.WINDOWS_DOORS]:
        "windows doors replacement installer",
    };

    return categoryMap[normalizedCategory] || "contractor service";
  }
}
