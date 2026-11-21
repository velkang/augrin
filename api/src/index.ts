import { api } from './app'
import { runScheduled } from './scheduled'

export default {
  fetch: api.fetch,

  async scheduled(controller, env) {
    await runScheduled(env, controller.scheduledTime)
  },
} satisfies ExportedHandler<Env>
