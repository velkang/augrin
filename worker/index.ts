import { api } from './api'
import { recordSnapshot } from './jobs/record'
import { TICKERS } from './config/constants'

export default {
  fetch: api.fetch,

  async scheduled(controller, env) {
    const result = await recordSnapshot({ db: env.DB, rpcUrl: env.BASE_RPC_URL, scheduledTime: controller.scheduledTime })
    if (result.inserted !== TICKERS.length) {
      console.warn('snapshot: fewer rows written than tickers', result)
    }
    if (result.failedTickers.length > 0) {
      console.warn('snapshot: some reads failed', result)
    }
  },
} satisfies ExportedHandler<Env>
