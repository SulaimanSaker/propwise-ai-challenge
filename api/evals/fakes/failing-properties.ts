// Eval-only: stands in for PropertiesService, the existing agency-scoped service the assistant's tools wrap.
// It fails the way a database outage would, so the failure passes through the REAL AssistantTools, agent loop and
// RunsService. The app itself has no switch for this; only the tool-failure case's own app instance uses it.

import type { PropertiesService } from '../../src/properties/properties.service';

export const OUTAGE_MESSAGE = 'Connection terminated unexpectedly';

export const failingPropertiesService: Pick<PropertiesService, 'search' | 'get'> = {
  search: async () => {
    throw new Error(OUTAGE_MESSAGE);
  },
  get: async () => {
    throw new Error(OUTAGE_MESSAGE);
  },
};
