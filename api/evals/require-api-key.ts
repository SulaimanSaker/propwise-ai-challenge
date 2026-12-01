import 'dotenv/config';

// The evals use the real model. Without a key every case would fail as a "failed run", which reads like a real result.
if (!process.env.ANTHROPIC_API_KEY) {
  throw new Error('ANTHROPIC_API_KEY is not set in api/.env: the evals call the real model.');
}
