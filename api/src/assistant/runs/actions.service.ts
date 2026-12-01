import { LockMode } from '@mikro-orm/core';
import { EntityManager } from '@mikro-orm/postgresql';
import { BadRequestException, ConflictException, Injectable, NotFoundException } from '@nestjs/common';
import { AuthAgent } from '../../auth/decorators';
import { toProposedActionDto, toTaskDto } from '../../common/dto';
import { Agency, Agent, AssistantAction, FollowUpPayload, Lead, Task } from '../../entities';

/**
 * Approve and reject. The action row is locked for the whole decision, so two approvals at once still make one task
 * (and `task_id` is unique as a second guard). Approving twice returns the same task; switching decision is a 409.
 */
@Injectable()
export class ActionsService {
  constructor(private readonly em: EntityManager) {}

  async approve(agent: AuthAgent, leadId: string, runId: string, actionId: string) {
    const id = await this.findScoped(agent.agencyId, leadId, runId, actionId);
    return this.em.transactional(async (em) => {
      const action = await em.findOneOrFail(AssistantAction, id, { lockMode: LockMode.PESSIMISTIC_WRITE });
      if (action.type !== 'create_follow_up_task') throw new BadRequestException(`Approving "${action.type}" is not supported yet.`);
      if (action.status === 'rejected') throw new ConflictException('This action was rejected and cannot be approved.');

      if (action.status === 'approved') {
        const task = await em.findOneOrFail(Task, action.taskId!, { populate: ['createdBy'] });
        return { action: toProposedActionDto(action), task: toTaskDto(task), warnings: [] as string[] };
      }

      const payload = action.payload as FollowUpPayload;
      const task = em.create(Task, {
        agency: em.getReference(Agency, agent.agencyId),
        lead: em.getReference(Lead, leadId),
        title: payload.task.title,
        notes: payload.task.notes,
        dueAt: payload.task.dueAt ? new Date(payload.task.dueAt) : null,
        status: 'open',
        createdBy: await em.findOneOrFail(Agent, { id: agent.id, agency: agent.agencyId }),
      });
      action.status = 'approved';
      action.taskId = task.id;
      action.decidedBy = em.getReference(Agent, agent.id);
      action.decidedAt = new Date();
      await em.flush();
      return { action: toProposedActionDto(action), task: toTaskDto(task), warnings: [] as string[] };
    });
  }

  async reject(agent: AuthAgent, leadId: string, runId: string, actionId: string) {
    const id = await this.findScoped(agent.agencyId, leadId, runId, actionId);
    return this.em.transactional(async (em) => {
      const action = await em.findOneOrFail(AssistantAction, id, { lockMode: LockMode.PESSIMISTIC_WRITE });
      if (action.status === 'approved') throw new ConflictException('This action was approved and cannot be rejected.');
      if (action.status === 'pending_approval') {
        action.status = 'rejected';
        action.decidedBy = em.getReference(Agent, agent.id);
        action.decidedAt = new Date();
        await em.flush();
      }
      return { action: toProposedActionDto(action) };
    });
  }

  /** The action only if it belongs to that run, of that lead, of the agent's agency. Anything else is a 404. */
  private async findScoped(agencyId: string, leadId: string, runId: string, actionId: string): Promise<string> {
    const action = await this.em.fork().findOne(AssistantAction, {
      id: actionId,
      agency: agencyId,
      run: { id: runId, lead: leadId, agency: agencyId },
    });
    if (!action) throw new NotFoundException('Action not found');
    return action.id;
  }
}
