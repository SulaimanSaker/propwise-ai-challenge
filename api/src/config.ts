import 'dotenv/config';

function required(name: string): string {
  const value = process.env[name];
  if (!value) {
    throw new Error(`${name} is not set. Copy api/.env.example to api/.env.`);
  }
  return value;
}

// Read lazily so tests can point DATABASE_URL at the test database before anything connects.
export const config = {
  port: () => Number(process.env.PORT ?? 3001),
  databaseUrl: () => required('DATABASE_URL'),
  jwtSecret: () => required('JWT_SECRET'),
  whatsappWebhookToken: () => required('WHATSAPP_WEBHOOK_TOKEN'),
  anthropicApiKey: () => required('ANTHROPIC_API_KEY'),
  /** The Claude model the assistant uses. */
  assistantModel: () => process.env.ASSISTANT_MODEL || 'claude-haiku-5-5',
  /** How hard the model thinks: low | medium | high. */
  assistantEffort: (): 'low' | 'medium' | 'high' => {
    const value = process.env.ASSISTANT_EFFORT || 'medium';
    if (value !== 'low' && value !== 'medium' && value !== 'high') throw new Error(`ASSISTANT_EFFORT must be low, medium or high, not "${value}"`);
    return value;
  },
};
