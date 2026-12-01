import { Body, Controller, Get, HttpCode, Param, ParseUUIDPipe, Post } from '@nestjs/common';
import { AuthAgent, CurrentAgent } from '../../auth/decorators';
import { ActionsService } from './actions.service';
import { StartRunDto } from './runs.dto';
import { RunsService } from './runs.service';

@Controller('leads/:leadId/assistant/runs')
export class RunsController {
  constructor(
    private readonly runs: RunsService,
    private readonly actions: ActionsService,
  ) {}

  @Post()
  start(@CurrentAgent() agent: AuthAgent, @Param('leadId', ParseUUIDPipe) leadId: string, @Body() dto: StartRunDto) {
    return this.runs.startManual(agent, leadId, dto.messageId);
  }

  @Get()
  list(@CurrentAgent() agent: AuthAgent, @Param('leadId', ParseUUIDPipe) leadId: string) {
    return this.runs.list(agent.agencyId, leadId);
  }

  @Get(':runId')
  get(@CurrentAgent() agent: AuthAgent, @Param('leadId', ParseUUIDPipe) leadId: string, @Param('runId', ParseUUIDPipe) runId: string) {
    return this.runs.get(agent.agencyId, leadId, runId);
  }

  @Post(':runId/actions/:actionId/approve')
  @HttpCode(200)
  approve(
    @CurrentAgent() agent: AuthAgent,
    @Param('leadId', ParseUUIDPipe) leadId: string,
    @Param('runId', ParseUUIDPipe) runId: string,
    @Param('actionId', ParseUUIDPipe) actionId: string,
  ) {
    return this.actions.approve(agent, leadId, runId, actionId);
  }

  @Post(':runId/actions/:actionId/reject')
  @HttpCode(200)
  reject(
    @CurrentAgent() agent: AuthAgent,
    @Param('leadId', ParseUUIDPipe) leadId: string,
    @Param('runId', ParseUUIDPipe) runId: string,
    @Param('actionId', ParseUUIDPipe) actionId: string,
  ) {
    return this.actions.reject(agent, leadId, runId, actionId);
  }
}
