import { api } from './app'
import { KEEPER_CRON } from './config'
import { runKeeperScheduled } from './calls/keeper-run'
import { runScheduled } from './scheduled'

export default {
  fetch: api.fetch,

  async scheduled(controller, env) {
    if (controller.cron === KEEPER_CRON) {
      await runKeeperScheduled(env, controller.scheduledTime)
      return
    }
    await runScheduled(env, controller.scheduledTime)
  },
} satisfies ExportedHandler<Env>
