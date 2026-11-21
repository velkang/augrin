import { api } from './api'
import { recordSnapshot } from './jobs/record'

export default {
  fetch: api.fetch,

  async scheduled(controller, env) {
    const result = await recordSnapshot({ db: env.DB, rpcUrl: env.BASE_RPC_URL, scheduledTime: controller.scheduledTime })
    if (result.failedTickers.length > 0) {
      console.warn('snapshot: some reads failed', result)
    }
  },
} satisfies ExportedHandler<Env>
