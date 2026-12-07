import { WebFetchParams, type WebFetchParamsInput } from '@personal-agent/protocol'

import { defineBinder } from '../binder'
import type { CapabilityPlugin } from '../plugin'
import { fail } from './helpers'
import { WebFetchError, fetchWebPage } from './web-fetch-core'

export {
  WebFetchError,
  checkFetchUrl,
  ensureResolvablePublicHost,
  fetchWebPage,
  htmlToReadableText,
  isBlockedIpAddress
} from './web-fetch-core'

export const webFetchPlugin: CapabilityPlugin = {
  name: 'web_fetch',
  descriptor: {
    name: 'web_fetch',
    kind: 'READ',
    description:
      '按 URL 抓取公开网页正文，支持 HTML 可读性提取或原始文本模式，用于阅读已知链接的页面内容'
  },
  bindArguments: defineBinder('web_fetch', WebFetchParams),
  async execute(call) {
    try {
      const result = await fetchWebPage(call.bound.args as unknown as WebFetchParamsInput)
      return { ok: true as const, ...result }
    } catch (e) {
      if (e instanceof WebFetchError) {
        return fail(e.code, e.message)
      }
      return fail('WEB_FETCH_FAILED', e instanceof Error ? e.message : String(e))
    }
  }
}
