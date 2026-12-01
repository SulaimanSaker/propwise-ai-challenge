import { UniqueConstraintViolationException } from '@mikro-orm/core';
import { EntityManager } from '@mikro-orm/postgresql';
import { ConflictException, Inject, Injectable, Logger, NotFoundException, OnApplicationBootstrap, UnprocessableEntityException } from '@nestjs/common';
import { AuthAgent } from '../../auth/decorators';
import { toAssistantRunDto } from '../../common/dto';
import {
  Agency,
  Agent,
  AssistantAction,
  AssistantRun,
  AssistantRunTrigger,
  EMPTY_REQUIREMENTS,
  Lead,
  Message,
  Property,
} from '../../entities';
import { LeadsService } from '../../leads/leads.service';
import { AgentError, runAgent } from '../agent/agent';
import { MODEL_CLIENT, ModelClient } from '../agent/model-client';
import { ConversationMessage } from '../agent/prompt';
import { AssistantTools } from '../agent/tools';
import { findDuplicates } from '../logic/listing-checks';
import { CandidateListing } from '../logic/recommendations';
import { buildRunResult } from './run-result';

/** Messages of context before the analysed one. */
const CONVERSATION_WINDOW = 30;
const RUNS_LISTED = 50;
const DEFAULT_TIME_ZONE = 'Asia/Dubai';
const FAILED_SUMMARY = 'The assistant could not finish this analysis. Nothing was saved or changed.';

function toCandidate(property: Property): CandidateListing {
  return {
    id: property.id,
    reference: property.reference,
    title: property.title,
    area: property.area,
    building: property.building ?? null,
    type: property.type,
    bedrooms: property.bedrooms,
    sizeSqft: property.sizeSqft,
    priceAed: property.priceAed,
    annualRentAed: property.annualRentAed ?? null,
    status: property.status,
    listedAt: property.listedAt.toISOString(),
  };
}

@Injectable()
export class RunsService implements OnApplicationBootstrap {
  private readonly logger = new Logger(RunsService.name);

  constructor(
    private readonly em: EntityManager,
    private readonly leads: LeadsService,
    private readonly tools: AssistantTools,
    @Inject(MODEL_CLIENT) private readonly model: ModelClient,
  ) {}

  /** A run that was in progress when the API stopped can never finish: end it, or it would block its lead forever. */
  async onApplicationBootstrap() {
    const ended = await this.em.fork().nativeUpdate(
      AssistantRun,
      { status: 'running' },
      { status: 'failed', error: 'The API restarted while this run was in progress.', summary: FAILED_SUMMARY, finishedAt: new Date() },
    );
    if (ended > 0) this.logger.warn(`Marked ${ended} interrupted assistant run(s) as failed.`);
  }

  /** The button: analyse one message (default: the latest inbound) and answer with the finished run. */
  async startManual(agent: AuthAgent, leadId: string, messageId?: string) {
    const lead = await this.leads.findLead(agent.agencyId, leadId);
    let message: Message | null;
    if (messageId) {
      message = await this.em.findOne(Message, { id: messageId, lead });
      if (!message) throw new NotFoundException('Message not found');
      if (message.direction !== 'inbound') throw new UnprocessableEntityException('Only a message from the lead can be analysed.');
    } else {
      message = await this.em.findOne(Message, { lead, direction: 'inbound' }, { orderBy: { sentAt: 'desc', id: 'desc' } });
      if (!message) throw new UnprocessableEntityException('This lead has not sent a message yet.');
    }
    const run = await this.createRun(lead, [message], 'manual', this.em.getReference(Agent, agent.id));
    await this.execute(run.id);
    return this.get(agent.agencyId, leadId, run.id);
  }

  /** Saves the run as `running`. The database allows one running run per lead: a second one is a 409. */
  async createRun(lead: Lead, messages: Message[], trigger: AssistantRunTrigger, startedBy: Agent | null): Promise<AssistantRun> {
    const newest = messages[messages.length - 1];
    const run = this.em.create(AssistantRun, {
      agency: this.em.getReference(Agency, lead.agency.id),
      lead,
      messageId: newest.id,
      messageIds: messages.map((message) => message.id),
      trigger,
      startedBy,
      requirements: EMPTY_REQUIREMENTS,
    });
    try {
      await this.em.flush();
    } catch (error) {
      if (error instanceof UniqueConstraintViolationException) {
        this.em.clear();
        throw new ConflictException('The assistant is already working on this lead.');
      }
      throw error;
    }
    return run;
  }

  /** Runs the agent for a saved run and stores the outcome. Never throws for a model or tool failure: the run says it failed. */
  async execute(runId: string): Promise<void> {
    const em = this.em.fork();
    const run = await em.findOneOrFail(AssistantRun, runId, { populate: ['lead', 'lead.assignedAgent', 'startedBy'] });
    const agencyId = run.agency.id;
    try {
      const analysed = await em.findOneOrFail(Message, run.messageId);
      const context = await this.loadContext(em, run, analysed);
      const outcome = await runAgent({ client: this.model, tools: this.tools.forAgency(agencyId), context });

      const ids = [...new Set(outcome.analysis.recommendations.map((item) => item.propertyId))];
      const facts = await this.loadListingFacts(em, agencyId, ids);
      const result = buildRunResult(outcome.analysis, {
        ...facts,
        knownAreas: context.knownAreas,
        sentAt: analysed.sentAt,
        timeZone: context.timeZone,
      });

      run.requirements = result.requirements;
      run.recommendations = result.recommendations;
      run.summary = result.summary;
      run.trace = outcome.trace;
      this.recordUsage(run, outcome.usage);
      if (result.followUp) {
        em.create(AssistantAction, {
          agency: run.agency,
          run,
          position: 0,
          type: 'create_follow_up_task',
          payload: result.followUp,
        });
      }
      run.status = 'completed';
    } catch (error) {
      if (!(error instanceof AgentError)) this.logger.error(`Assistant run ${run.id} failed`, error instanceof Error ? error.stack : error);
      run.status = 'failed';
      run.error = error instanceof Error ? error.message : String(error);
      run.requirements = EMPTY_REQUIREMENTS;
      run.recommendations = [];
      run.priceChecks = [];
      run.summary = FAILED_SUMMARY;
      if (error instanceof AgentError) {
        run.trace = error.trace;
        this.recordUsage(run, error.usage);
      }
    }
    run.finishedAt = new Date();
    await em.flush();
  }

  async list(agencyId: string, leadId: string) {
    const lead = await this.leads.findLead(agencyId, leadId);
    const runs = await this.em.find(AssistantRun, { lead, agency: agencyId }, { orderBy: { createdAt: 'desc', id: 'desc' }, limit: RUNS_LISTED });
    const actions = await this.actionsOf(runs.map((run) => run.id));
    return runs.map((run) => toAssistantRunDto(run, actions.get(run.id) ?? []));
  }

  async get(agencyId: string, leadId: string, runId: string) {
    const run = await this.em.fork().findOne(AssistantRun, { id: runId, lead: leadId, agency: agencyId });
    if (!run) throw new NotFoundException('Run not found');
    const actions = await this.actionsOf([run.id]);
    return toAssistantRunDto(run, actions.get(run.id) ?? []);
  }

  private async actionsOf(runIds: string[]): Promise<Map<string, AssistantAction[]>> {
    const byRun = new Map<string, AssistantAction[]>();
    if (runIds.length === 0) return byRun;
    const actions = await this.em.fork().find(AssistantAction, { run: { $in: runIds } }, { orderBy: { position: 'asc' } });
    for (const action of actions) byRun.set(action.run.id, [...(byRun.get(action.run.id) ?? []), action]);
    return byRun;
  }

  private recordUsage(run: AssistantRun, usage: { inputTokens: number; outputTokens: number; costUsd: number }) {
    run.inputTokens = usage.inputTokens;
    run.outputTokens = usage.outputTokens;
    run.costUsd = usage.costUsd.toFixed(6);
  }

  private async loadContext(em: EntityManager, run: AssistantRun, analysed: Message) {
    const newestFirst = await em.find(
      Message,
      { lead: run.lead, sentAt: { $lte: analysed.sentAt } },
      { orderBy: { sentAt: 'desc', id: 'desc' }, limit: CONVERSATION_WINDOW },
    );
    const messages: ConversationMessage[] = newestFirst.reverse().map((message) => ({
      id: message.id,
      direction: message.direction,
      sentAt: message.sentAt,
      body: message.body,
    }));
    const areaRows = await em
      .createQueryBuilder(Property, 'p')
      .select('p.area', true)
      .where({ agency: run.agency.id })
      .orderBy({ area: 'asc' })
      .execute<Array<{ area: string }>>('all');
    return {
      leadName: run.lead.name,
      messages,
      newMessageIds: run.messageIds,
      timeZone: run.startedBy?.timezone ?? run.lead.assignedAgent?.timezone ?? DEFAULT_TIME_ZONE,
      knownAreas: areaRows.map((row) => row.area),
    };
  }

  /** The recommended listings (agency-scoped: another agency's id is simply absent) and any copies in the same buildings. */
  private async loadListingFacts(em: EntityManager, agencyId: string, ids: string[]) {
    const listings = new Map<string, CandidateListing>();
    if (ids.length === 0) return { listings, duplicateOf: new Map<string, string>() };
    const recommended = await em.find(Property, { agency: agencyId, id: { $in: ids } });
    const buildings = [...new Set(recommended.map((property) => property.building).filter((building): building is string => Boolean(building)))];
    const neighbours = buildings.length > 0 ? await em.find(Property, { agency: agencyId, building: { $in: buildings } }) : [];
    for (const property of [...recommended, ...neighbours]) listings.set(property.id, toCandidate(property));
    return { listings, duplicateOf: findDuplicates([...listings.values()]) };
  }
}
