import { lookup as dnsLookup } from 'node:dns/promises'

import {
  ERROR_CODE,
  type WebFetchExtractMode,
  type WebFetchParamsInput
} from '@personal-agent/protocol'

export const WEB_FETCH_USER_AGENT = 'PersonalAgent/1.0 (compatible; web_fetch)'
export const WEB_FETCH_DEFAULT_MAX_BYTES = 5 * 1024 * 1024
export const WEB_FETCH_MAX_REDIRECTS = 5

export type WebFetchUrlCheckCode =
  | typeof ERROR_CODE.WEB_FETCH_INVALID_URL
  | typeof ERROR_CODE.WEB_FETCH_BLOCKED_URL
  | typeof ERROR_CODE.WEB_FETCH_FAILED

export interface WebFetchUrlCheckResult {
  readonly ok: true
  readonly url: URL
}

export interface WebFetchUrlCheckFailure {
  readonly ok: false
  readonly code: WebFetchUrlCheckCode
  readonly reason: string
}

export type WebFetchUrlCheckOutcome = WebFetchUrlCheckResult | WebFetchUrlCheckFailure

export class WebFetchError extends Error {
  constructor(
    public readonly code: string,
    message: string
  ) {
    super(message)
    this.name = 'WebFetchError'
  }
}

function parseIpv4(hostname: string): number[] | null {
  const parts = hostname.split('.')
  if (parts.length !== 4) return null
  const nums = parts.map((part) => Number.parseInt(part, 10))
  if (nums.some((n) => Number.isNaN(n) || n < 0 || n > 255)) return null
  return nums
}

function isBlockedIpv4(nums: readonly number[]): boolean {
  const [a, b] = nums
  if (a === 127 || a === 0 || a === 10) return true
  if (a === 169 && b === 254) return true
  if (a === 192 && b === 168) return true
  if (a === 172 && b >= 16 && b <= 31) return true
  return false
}

export function isBlockedIpAddress(address: string): boolean {
  const normalized = address.toLowerCase().replace(/^\[|\]$/g, '')
  if (normalized === '::1') return true
  if (normalized.startsWith('fe80:')) return true
  if (/^f[cd][0-9a-f]{0,2}:/i.test(normalized)) return true

  if (normalized.startsWith('::ffff:')) {
    const mapped = normalized.slice('::ffff:'.length)
    const dotted = parseIpv4(mapped)
    if (dotted !== null) {
      return isBlockedIpv4(dotted)
    }
    const hexMatch = /^([0-9a-f]{1,4}):([0-9a-f]{1,4})$/i.exec(mapped)
    if (hexMatch) {
      const hi = Number.parseInt(hexMatch[1], 16)
      const lo = Number.parseInt(hexMatch[2], 16)
      return isBlockedIpv4([(hi >> 8) & 0xff, hi & 0xff, (lo >> 8) & 0xff, lo & 0xff])
    }
  }

  const ipv4 = parseIpv4(normalized)
  if (ipv4 !== null) {
    return isBlockedIpv4(ipv4)
  }
  return false
}

function isBlockedHostname(hostname: string): boolean {
  const normalized = hostname.toLowerCase().replace(/^\[|\]$/g, '')
  if (normalized === 'localhost' || normalized.endsWith('.localhost')) return true
  if (normalized === '0.0.0.0') return true

  const isLiteralIp = parseIpv4(normalized) !== null || normalized.includes(':')
  if (isLiteralIp) {
    return isBlockedIpAddress(normalized)
  }
  return false
}

export interface DnsLookupOptions {
  readonly all: true
  readonly verbatim?: boolean
}

export interface DnsLookupRecord {
  readonly address: string
  readonly family?: number
}

export type DnsLookupFn = (
  hostname: string,
  options: DnsLookupOptions
) => Promise<readonly DnsLookupRecord[]>

export async function ensureResolvablePublicHost(
  hostname: string,
  lookupFn: DnsLookupFn = dnsLookup
): Promise<WebFetchUrlCheckFailure | { ok: true }> {
  const normalized = hostname.toLowerCase().replace(/^\[|\]$/g, '')
  const isLiteralIp = parseIpv4(normalized) !== null || normalized.includes(':')

  if (isLiteralIp) {
    if (isBlockedIpAddress(normalized)) {
      return {
        ok: false,
        code: ERROR_CODE.WEB_FETCH_BLOCKED_URL,
        reason: '禁止访问本地或内网地址'
      }
    }
    return { ok: true }
  }

  try {
    const records = await lookupFn(normalized, { all: true, verbatim: true })
    if (records.length === 0) {
      return {
        ok: false,
        code: ERROR_CODE.WEB_FETCH_FAILED,
        reason: 'DNS 无解析结果'
      }
    }
    for (const record of records) {
      if (isBlockedIpAddress(record.address)) {
        return {
          ok: false,
          code: ERROR_CODE.WEB_FETCH_BLOCKED_URL,
          reason: '禁止访问解析到本地或内网的域名'
        }
      }
    }
  } catch {
    return {
      ok: false,
      code: ERROR_CODE.WEB_FETCH_FAILED,
      reason: 'DNS 解析失败'
    }
  }

  return { ok: true }
}

export function checkFetchUrl(rawUrl: string): WebFetchUrlCheckOutcome {
  const trimmed = rawUrl.trim()
  if (!trimmed) {
    return {
      ok: false,
      code: ERROR_CODE.WEB_FETCH_INVALID_URL,
      reason: 'URL 不能为空'
    }
  }

  let parsed: URL
  try {
    parsed = new URL(trimmed)
  } catch {
    return {
      ok: false,
      code: ERROR_CODE.WEB_FETCH_INVALID_URL,
      reason: 'URL 格式无效'
    }
  }

  if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
    return {
      ok: false,
      code: ERROR_CODE.WEB_FETCH_BLOCKED_URL,
      reason: '仅允许 http 与 https 协议'
    }
  }

  if (parsed.username || parsed.password) {
    return {
      ok: false,
      code: ERROR_CODE.WEB_FETCH_BLOCKED_URL,
      reason: 'URL 不允许包含登录凭据'
    }
  }

  if (isBlockedHostname(parsed.hostname)) {
    return {
      ok: false,
      code: ERROR_CODE.WEB_FETCH_BLOCKED_URL,
      reason: '禁止访问本地或内网地址'
    }
  }

  return { ok: true, url: parsed }
}

export function decodeHtmlEntities(text: string): string {
  return text
    .replace(/&nbsp;/gi, ' ')
    .replace(/&amp;/gi, '&')
    .replace(/&lt;/gi, '<')
    .replace(/&gt;/gi, '>')
    .replace(/&quot;/gi, '"')
    .replace(/&#39;/gi, "'")
    .replace(/&#x([0-9a-f]+);/gi, (_, hex: string) =>
      String.fromCodePoint(Number.parseInt(hex, 16))
    )
    .replace(/&#(\d+);/g, (_, num: string) => String.fromCodePoint(Number.parseInt(num, 10)))
}

export function extractHtmlTitle(html: string): string {
  const match = html.match(/<title[^>]*>([\s\S]*?)<\/title>/i)
  if (!match?.[1]) return ''
  return decodeHtmlEntities(match[1].replace(/\s+/g, ' ').trim())
}

export function htmlToReadableText(html: string): string {
  let text = html
  text = text.replace(/<script[\s\S]*?<\/script>/gi, '')
  text = text.replace(/<style[\s\S]*?<\/style>/gi, '')
  text = text.replace(/<noscript[\s\S]*?<\/noscript>/gi, '')
  text = text.replace(/<svg[\s\S]*?<\/svg>/gi, '')
  text = text.replace(
    /<\/?(?:p|div|br|li|h[1-6]|tr|table|section|article|header|footer|main|nav|blockquote|pre|hr)[^>]*>/gi,
    '\n'
  )
  text = text.replace(/<[^>]+>/g, ' ')
  text = decodeHtmlEntities(text)
  text = text.replace(/\r/g, '')
  text = text
    .split('\n')
    .map((line) => line.replace(/\s+/g, ' ').trim())
    .filter((line) => line.length > 0)
    .join('\n')
  return text.trim()
}

export function extractFetchedContent(
  body: string,
  contentType: string | undefined,
  extract: WebFetchExtractMode
): { title: string; content: string } {
  const mediaType = (contentType ?? '').split(';')[0]?.trim().toLowerCase()
  const looksHtml =
    mediaType.includes('html') ||
    body.trimStart().startsWith('<!DOCTYPE') ||
    body.trimStart().startsWith('<html')

  if (extract === 'raw' || !looksHtml) {
    return { title: '', content: body }
  }

  return {
    title: extractHtmlTitle(body),
    content: htmlToReadableText(body)
  }
}

export function truncateText(text: string, maxChars: number): { text: string; truncated: boolean } {
  if (text.length <= maxChars) {
    return { text, truncated: false }
  }
  const suffix = '\n\n[content truncated]'
  const sliceEnd = Math.max(0, maxChars - suffix.length)
  return { text: `${text.slice(0, sliceEnd)}${suffix}`, truncated: true }
}

export interface WebFetchHttpOptions {
  readonly fetchFn?: typeof fetch
  readonly lookupFn?: DnsLookupFn
  readonly maxBytes?: number
  readonly maxRedirects?: number
}

export async function fetchWebPage(
  params: WebFetchParamsInput,
  options: WebFetchHttpOptions = {}
): Promise<{
  url: string
  finalUrl: string
  title: string
  content: string
  contentType?: string
  statusCode?: number
  truncated: boolean
  extract: WebFetchExtractMode
}> {
  const fetchFn = options.fetchFn ?? globalThis.fetch
  const lookupFn = options.lookupFn ?? dnsLookup
  const maxBytes = options.maxBytes ?? WEB_FETCH_DEFAULT_MAX_BYTES
  const maxRedirects = options.maxRedirects ?? WEB_FETCH_MAX_REDIRECTS
  const timeoutMs = params.timeoutMs ?? 30_000
  const maxChars = params.maxChars ?? 32_000
  const extract = params.extract ?? 'readable'

  const initialCheck = checkFetchUrl(params.url)
  if (!initialCheck.ok) {
    throw new WebFetchError(initialCheck.code, initialCheck.reason)
  }

  let currentUrl = initialCheck.url.href
  let response: Response | undefined
  let redirects = 0

  while (redirects <= maxRedirects) {
    const guard = checkFetchUrl(currentUrl)
    if (!guard.ok) {
      throw new WebFetchError(guard.code, guard.reason)
    }

    const dnsGuard = await ensureResolvablePublicHost(guard.url.hostname, lookupFn)
    if (!dnsGuard.ok) {
      throw new WebFetchError(dnsGuard.code, dnsGuard.reason)
    }

    try {
      response = await fetchFn(guard.url.href, {
        method: 'GET',
        redirect: 'manual',
        headers: {
          Accept: 'text/html,application/xhtml+xml,text/plain;q=0.9,*/*;q=0.8',
          'User-Agent': WEB_FETCH_USER_AGENT
        },
        signal: AbortSignal.timeout(timeoutMs)
      })
    } catch (e) {
      if (e instanceof Error && e.name === 'TimeoutError') {
        throw new WebFetchError(ERROR_CODE.WEB_FETCH_TIMEOUT, `请求超时（${timeoutMs}ms）`)
      }
      throw new WebFetchError(
        ERROR_CODE.WEB_FETCH_FAILED,
        `网络请求失败: ${e instanceof Error ? e.message : String(e)}`
      )
    }

    if (response.status >= 300 && response.status < 400) {
      const location = response.headers.get('location')
      if (!location) {
        throw new WebFetchError(
          ERROR_CODE.WEB_FETCH_FAILED,
          `重定向响应缺少 Location 头（HTTP ${response.status}）`
        )
      }
      currentUrl = new URL(location, currentUrl).href
      redirects += 1
      continue
    }

    break
  }

  if (!response) {
    throw new WebFetchError(ERROR_CODE.WEB_FETCH_FAILED, '未获得有效 HTTP 响应')
  }

  if (redirects > maxRedirects) {
    throw new WebFetchError(ERROR_CODE.WEB_FETCH_FAILED, `重定向次数超过上限（${maxRedirects}）`)
  }

  if (!response.ok) {
    throw new WebFetchError(
      ERROR_CODE.WEB_FETCH_FAILED,
      `HTTP ${response.status} ${response.statusText}`.trim()
    )
  }

  const contentLengthHeader = response.headers.get('content-length')
  if (contentLengthHeader) {
    const contentLength = Number.parseInt(contentLengthHeader, 10)
    if (!Number.isNaN(contentLength) && contentLength > maxBytes) {
      throw new WebFetchError(
        ERROR_CODE.WEB_FETCH_TOO_LARGE,
        `响应体过大（${contentLength} 字节，上限 ${maxBytes} 字节）`
      )
    }
  }

  const rawBuffer = Buffer.from(await response.arrayBuffer())
  if (rawBuffer.byteLength > maxBytes) {
    throw new WebFetchError(
      ERROR_CODE.WEB_FETCH_TOO_LARGE,
      `响应体过大（${rawBuffer.byteLength} 字节，上限 ${maxBytes} 字节）`
    )
  }

  const contentType = response.headers.get('content-type') ?? undefined
  const charsetMatch = contentType?.match(/charset=([^;]+)/i)
  const charset = charsetMatch?.[1]?.trim().replace(/^"|"$/g, '').toLowerCase() ?? 'utf-8'
  const body =
    charset === 'utf-8' || charset === 'utf8'
      ? rawBuffer.toString('utf8')
      : rawBuffer.toString('latin1')

  const extracted = extractFetchedContent(body, contentType, extract)
  const truncatedResult = truncateText(extracted.content, maxChars)

  return {
    url: params.url.trim(),
    finalUrl: response.url && response.url.length > 0 ? response.url : currentUrl,
    title: extracted.title,
    content: truncatedResult.text,
    contentType,
    statusCode: response.status,
    truncated: truncatedResult.truncated,
    extract
  }
}
