import { Entity, Enum, Index, ManyToOne, PrimaryKey, Property, OptionalProps } from '@mikro-orm/core';
import { randomUUID } from 'node:crypto';
import { Agency } from './agency.entity';
import { Agent } from './agent.entity';
import { Lead } from './lead.entity';

export const ASSISTANT_RUN_TRIGGERS = ['manual', 'whatsapp'] as const;
export type AssistantRunTrigger = (typeof ASSISTANT_RUN_TRIGGERS)[number];

export const ASSISTANT_RUN_STATUSES = ['running', 'completed', 'failed'] as const;
export type AssistantRunStatus = (typeof ASSISTANT_RUN_STATUSES)[number];

/** What the lead wants, as in the API contract (TASK.md). */
export interface RunRequirements {
  locations: string[];
  bedrooms: number | null;
  budgetAed: { min: number | null; max: number | null };
  propertyType: 'apartment' | 'villa' | 'townhouse' | 'penthouse' | null;
  intent: 'buy' | 'rent' | 'unknown';
  preferences: string[];
}

export interface RunRecommendation {
  propertyId: string;
  reason: string;
  /** Extra fields for the apps (the contract allows additions). */
  reference: string;
  title: string;
  priceAed: number;
  grossYieldPct: number | null;
}

export interface RunTraceEntry {
  tool: string;
  input: unknown;
  output?: unknown;
  error?: string;
  durationMs: number;
}

export const EMPTY_REQUIREMENTS: RunRequirements = {
  locations: [],
  bedrooms: null,
  budgetAed: { min: null, max: null },
  propertyType: null,
  intent: 'unknown',
  preferences: [],
};

/**
 * One analysis of a lead's message(s) by the AI assistant. Saving a run changes nothing else:
 * proposed actions wait in `assistant_actions` until an agent approves them.
 */
@Entity({ tableName: 'assistant_runs' })
@Index({ properties: ['lead', 'createdAt'] })
// At most one run in progress per lead (TASK.md part 6). Enforced by the database, not by a check-then-insert.
@Index({
  name: 'assistant_runs_one_running_per_lead',
  expression: `create unique index "assistant_runs_one_running_per_lead" on "assistant_runs" ("lead_id") where "status" = 'running'`,
})
export class AssistantRun {
  [OptionalProps]?: 'status' | 'createdAt' | 'recommendations' | 'summary' | 'priceChecks' | 'trace' | 'inputTokens' | 'outputTokens' | 'costUsd';

  @PrimaryKey({ type: 'uuid' })
  id: string = randomUUID();

  @ManyToOne({ entity: () => Agency })
  agency!: Agency;

  @ManyToOne({ entity: () => Lead })
  lead!: Lead;

  /** The message analysed: for a WhatsApp burst, the latest one. */
  @Property({ type: 'uuid' })
  messageId!: string;

  /** Every message the run read as new. */
  @Property({ type: 'json' })
  messageIds!: string[];

  @Enum({ items: [...ASSISTANT_RUN_TRIGGERS] })
  trigger!: AssistantRunTrigger;

  /** Who pressed the button; null for a WhatsApp run. */
  @ManyToOne({ entity: () => Agent, nullable: true })
  startedBy?: Agent | null;

  @Enum({ items: [...ASSISTANT_RUN_STATUSES] })
  status: AssistantRunStatus = 'running';

  @Property({ type: 'text', nullable: true })
  error?: string | null;

  @Property({ type: 'json' })
  requirements!: RunRequirements;

  @Property({ type: 'json' })
  recommendations: RunRecommendation[] = [];

  @Property({ type: 'text' })
  summary: string = '';

  @Property({ type: 'json' })
  priceChecks: unknown[] = [];

  @Property({ type: 'json' })
  trace: RunTraceEntry[] = [];

  @Property({ type: 'integer' })
  inputTokens: number = 0;

  @Property({ type: 'integer' })
  outputTokens: number = 0;

  /** What the run's model calls cost, from the token usage the API returned. */
  @Property({ type: 'decimal', precision: 12, scale: 6 })
  costUsd: string = '0';

  @Property({ type: 'datetime', columnType: 'timestamptz' })
  createdAt: Date = new Date();

  @Property({ type: 'datetime', columnType: 'timestamptz', nullable: true })
  finishedAt?: Date | null;
}
