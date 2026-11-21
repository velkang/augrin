import { api } from './api'
import { runScheduled } from './jobs/scheduled'

export default {
  fetch: api.fetch,

  async scheduled(controller, env) {
    await runScheduled(env, controller.scheduledTime)
  },
} satisfies ExportedHandler<Env>
