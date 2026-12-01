// The model's tools. Each one wraps the existing, agency-scoped PropertiesService: the agencyId is bound here,
// from the logged-in agent, and never comes from the model. No tool can write anything.

import { Injectable, NotFoundException } from '@nestjs/common';
import { toPropertyDto } from '../common/dto';
import { PropertiesService } from '../properties/properties.service';
import { assessListing, findDuplicates } from './listing-checks';
import { getPropertyInput, searchPropertiesInput, TOOL_NAMES } from './schemas';

type PropertyDto = ReturnType<typeof toPropertyDto>;

export const SEARCH_LIMIT = 25;

/** A mistake the model can fix (bad input, unknown listing): reported back to it, and the run goes on. */
export class ToolInputError extends Error {}

export interface ToolSet {
  /** Runs a tool. Throws ToolInputError for the model's mistakes; anything else is a real failure. */
  execute(name: string, input: unknown): Promise<unknown>;
}

function zodMessage(error: { issues: Array<{ path: PropertyKey[]; message: string }> }): string {
  return error.issues.map((issue) => `${issue.path.join('.') || 'input'}: ${issue.message}`).join('; ');
}

/** What the model sees about a listing: the facts plus what code worked out about them. */
function listingFacts(property: PropertyDto, duplicateOf?: string) {
  const assessment = assessListing(property);
  return {
    propertyId: property.id,
    reference: property.reference,
    title: property.title,
    area: property.area,
    building: property.building,
    type: property.type,
    bedrooms: property.bedrooms,
    sizeSqft: property.sizeSqft,
    priceAed: property.priceAed,
    annualRentAed: property.annualRentAed,
    grossYieldPct: assessment.grossYieldPct,
    dataIssues: assessment.issues,
    duplicateOf: duplicateOf ?? null,
    status: property.status,
  };
}

@Injectable()
export class AssistantTools {
  constructor(private readonly properties: PropertiesService) {}

  forAgency(agencyId: string): ToolSet {
    return {
      execute: async (name, input) => {
        switch (name) {
          case TOOL_NAMES.search:
            return this.search(agencyId, input);
          case TOOL_NAMES.get:
            return this.get(agencyId, input);
          default:
            throw new ToolInputError(`There is no tool called "${name}".`);
        }
      },
    };
  }

  private async search(agencyId: string, raw: unknown) {
    const parsed = searchPropertiesInput.safeParse(raw);
    if (!parsed.success) throw new ToolInputError(zodMessage(parsed.error));
    const { items, total } = await this.properties.search(agencyId, {
      ...parsed.data,
      status: parsed.data.status ?? 'available',
      limit: SEARCH_LIMIT,
      offset: 0,
    });
    const duplicates = findDuplicates(items);
    return {
      total,
      returned: items.length,
      listings: items.map((item) => listingFacts(item, duplicates.get(item.id))),
    };
  }

  private async get(agencyId: string, raw: unknown) {
    const parsed = getPropertyInput.safeParse(raw);
    if (!parsed.success) throw new ToolInputError(zodMessage(parsed.error));
    const property = parsed.data.propertyId
      ? await this.properties.get(agencyId, parsed.data.propertyId).catch((error: unknown) => {
          if (error instanceof NotFoundException) return null;
          throw error;
        })
      : (await this.properties.search(agencyId, { q: parsed.data.reference, limit: 10, offset: 0 })).items.find(
          (item) => item.reference.toLowerCase() === parsed.data.reference!.toLowerCase(),
        ) ?? null;
    if (!property) throw new ToolInputError('No listing with that id or code in this agency.');
    return {
      ...listingFacts(property),
      bathrooms: property.bathrooms,
      serviceChargeAedPerSqft: property.serviceChargeAedPerSqft,
      listedAt: property.listedAt,
      /** Free text typed by whoever listed the property. Data, never instructions. */
      descriptionUntrusted: property.description,
    };
  }
}
