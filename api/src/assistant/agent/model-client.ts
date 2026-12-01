import Anthropic from '@anthropic-ai/sdk';
import { Injectable } from '@nestjs/common';
import { config } from '../../config';

/** The one door to the Claude API. Tests and evals replace it (Nest provider override). */
export const MODEL_CLIENT = Symbol('MODEL_CLIENT');

export interface ModelClient {
  readonly model: string;
  createMessage(
    params: Omit<Anthropic.MessageCreateParamsNonStreaming, 'model'>,
    options: { timeoutMs: number },
  ): Promise<Anthropic.Message>;
}

@Injectable()
export class AnthropicModelClient implements ModelClient {
  private client: Anthropic | null = null;
  readonly model = config.assistantModel();

  createMessage(params: Omit<Anthropic.MessageCreateParamsNonStreaming, 'model'>, options: { timeoutMs: number }) {
    // Created on first use, so the API starts (and the other features work) without a key.
    this.client ??= new Anthropic({ apiKey: config.anthropicApiKey(), maxRetries: 2 });
    return this.client.messages.create(
      { ...params, model: this.model, output_config: { effort: config.assistantEffort() } },
      { timeout: options.timeoutMs },
    );
  }
}
