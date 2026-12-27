import { PieceAuth, Property } from '@activepieces/pieces-framework';
import { HttpMethod } from '@activepieces/pieces-common';
import { figraniumClient, FigraniumTaskListResponse } from './common/client';

export const figraniumAuth = PieceAuth.CustomAuth({
  displayName: 'Connection',
  required: true,
  props: {
    baseUrl: Property.ShortText({
      displayName: 'Base URL',
      description: 'Figranium Cloud URL or your self-hosted server URL',
      required: true,
      defaultValue: 'https://cloud.figranium.dev',
    }),
    apiKey: PieceAuth.SecretText({
      displayName: 'API Key',
      description: 'Generate this from Figranium Settings > API Key.',
      required: true,
    }),
  },
  validate: async ({ auth }) => {
    try {
      const response = await figraniumClient<FigraniumTaskListResponse>({
        baseUrl: auth.baseUrl,
        apiKey: auth.apiKey,
        method: HttpMethod.GET,
        resourceUri: '/api/tasks/list',
      });
      if (!response || !Array.isArray(response.tasks)) throw new Error('Invalid task list');
      return { valid: true };
    } catch (e) {
      return {
        valid: false,
        error: 'Could not connect to Figranium. Check the base URL and API key.',
      };
    }
  },
});
