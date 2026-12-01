import { Module } from '@nestjs/common';
import { LeadsModule } from '../leads/leads.module';
import { PropertiesModule } from '../properties/properties.module';
import { AnthropicModelClient, MODEL_CLIENT } from './agent/model-client';
import { AssistantTools } from './agent/tools';
import { ActionsService } from './runs/actions.service';
import { RunsController } from './runs/runs.controller';
import { RunsService } from './runs/runs.service';

@Module({
  imports: [LeadsModule, PropertiesModule],
  controllers: [RunsController],
  providers: [RunsService, ActionsService, AssistantTools, { provide: MODEL_CLIENT, useClass: AnthropicModelClient }],
  exports: [RunsService],
})
export class AssistantModule {}
