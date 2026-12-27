import { createAction, Property } from '@activepieces/pieces-framework';
import { HttpMethod } from '@activepieces/pieces-common';
import { figraniumAuth } from '../auth';
import { figraniumClient } from '../common/client';
import { taskIdDropdown } from '../common/props';

export const executeTaskAction = createAction({
  auth: figraniumAuth,
  name: 'execute_task',
  displayName: 'Execute Task',
  description: 'Run a saved Figranium task or queue it in Cloud',
  audience: 'both',
  aiMetadata: {
    description:
      'Runs a saved Figranium Task. Self-hosted servers return the result; Cloud queues an execution and returns its ID, with no runtime variable overrides. Each call starts a new execution, so retries run the task again.',
    idempotent: false,
  },
  props: {
    taskId: taskIdDropdown,
    variables: Property.Object({
      displayName: 'Variables',
      description: 'Key-value pairs passed into the task at runtime',
      required: false,
    }),
  },
  async run(context) {
    const { taskId, variables } = context.propsValue;
    if (!taskId || taskId === '.' || taskId === '..') throw new Error('A valid Task ID is required');
    return figraniumClient({
      baseUrl: context.auth.props.baseUrl,
      apiKey: context.auth.props.apiKey,
      method: HttpMethod.POST,
      resourceUri: `/api/tasks/${encodeURIComponent(taskId)}/api`,
      body: { variables: variables ?? {} },
    });
  },
});
