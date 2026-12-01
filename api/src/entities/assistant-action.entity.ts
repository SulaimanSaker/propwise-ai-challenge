import { Entity, Enum, Index, ManyToOne, PrimaryKey, Property, OptionalProps } from '@mikro-orm/core';
import { randomUUID } from 'node:crypto';
import { Agency } from './agency.entity';
import { Agent } from './agent.entity';
import { AssistantRun } from './assistant-run.entity';

export const ASSISTANT_ACTION_TYPES = ['create_follow_up_task', 'assign_lead'] as const;
export type AssistantActionType = (typeof ASSISTANT_ACTION_TYPES)[number];

export const ASSISTANT_ACTION_STATUSES = ['pending_approval', 'approved', 'rejected'] as const;
export type AssistantActionStatus = (typeof ASSISTANT_ACTION_STATUSES)[number];

export interface FollowUpPayload {
  task: { title: string; notes: string | null; dueAt: string | null };
  needsClarification: string | null;
  /** The run's recommended listings, so approval can check them again (part 9). */
  propertyIds: string[];
}

export interface AssignLeadPayload {
  agent: { id: string; name: string };
  reason: string;
}

/** Something the assistant proposes. Nothing happens until an agent approves it. */
@Entity({ tableName: 'assistant_actions' })
@Index({ properties: ['run', 'position'] })
export class AssistantAction {
  [OptionalProps]?: 'status' | 'createdAt';

  @PrimaryKey({ type: 'uuid' })
  id: string = randomUUID();

  @ManyToOne({ entity: () => Agency })
  agency!: Agency;

  @ManyToOne({ entity: () => AssistantRun })
  run!: AssistantRun;

  /** Order within the run. */
  @Property({ type: 'integer' })
  position!: number;

  @Enum({ items: [...ASSISTANT_ACTION_TYPES] })
  type!: AssistantActionType;

  @Enum({ items: [...ASSISTANT_ACTION_STATUSES] })
  status: AssistantActionStatus = 'pending_approval';

  @Property({ type: 'json' })
  payload!: FollowUpPayload | AssignLeadPayload;

  /** The task an approved follow-up created. Unique: approving twice can never make two tasks. */
  @Property({ type: 'uuid', nullable: true, unique: true })
  taskId?: string | null;

  @ManyToOne({ entity: () => Agent, nullable: true })
  decidedBy?: Agent | null;

  @Property({ type: 'datetime', columnType: 'timestamptz', nullable: true })
  decidedAt?: Date | null;

  @Property({ type: 'datetime', columnType: 'timestamptz' })
  createdAt: Date = new Date();
}
