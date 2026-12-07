import { describe, it, expect, vi, afterEach } from 'vitest'
import { ERROR_CODE } from '@personal-agent/protocol'
import {
  WebFetchError,
  checkFetchUrl,
  ensureResolvablePublicHost,
  fetchWebPage,
  htmlToReadableText,
  webFetchPlugin
} from '../../../src/main/capabilities/plugins/web-fetch'

describe('web_fetch URL guard', () => {
  it('拒绝空 URL 与非法协议', () => {
    expect(checkFetchUrl('   ').ok).toBe(false)
    expect(checkFetchUrl('file:///etc/passwd')).toMatchObject({
      ok: false,
      code: ERROR_CODE.WEB_FETCH_BLOCKED_URL
    })
    expect(checkFetchUrl('not-a-url')).toMatchObject({
      ok: false,
      code: ERROR_CODE.WEB_FETCH_INVALID_URL
    })
  })

  it('拒绝本地与内网地址', () => {
    expect(checkFetchUrl('http://127.0.0.1/admin').ok).toBe(false)
    expect(checkFetchUrl('http://localhost/').ok).toBe(false)
    expect(checkFetchUrl('http://192.168.1.10/').ok).toBe(false)
    expect(checkFetchUrl('http://169.254.169.254/latest/meta-data/').ok).toBe(false)
    expect(checkFetchUrl('http://[::ffff:127.0.0.1]/').ok).toBe(false)
  })

  it('允许公网 https URL', () => {
    const out = checkFetchUrl('https://example.com/docs')
    expect(out.ok).toBe(true)
    if (out.ok) {
      expect(out.url.href).toBe('https://example.com/docs')
    }
  })
})

describe('web_fetch HTML extraction', () => {
  it('从 HTML 提取标题与可读正文', () => {
    const html = `<!doctype html><html><head><title>Example &amp; Docs</title></head>
      <body><script>ignore()</script><h1>Hello</h1><p>World</p></body></html>`
    expect(htmlToReadableText(html)).toContain('Hello')
    expect(htmlToReadableText(html)).toContain('World')
    expect(htmlToReadableText(html)).not.toContain('ignore()')
  })
})

describe('web_fetch HTTP client', () => {
  const passthroughDns = vi.fn(async (hostname: string) => {
    if (hostname === 'example.com') {
      return [{ address: '93.184.216.34', family: 4 }]
    }
    throw new Error(`unexpected dns lookup: ${hostname}`)
  })

  afterEach(() => {
    vi.restoreAllMocks()
    passthroughDns.mockClear()
  })

  it('拒绝解析到环回地址的域名', async () => {
    const mockLookup = vi.fn(async () => [{ address: '127.0.0.1', family: 4 }])
    const dnsGuard = await ensureResolvablePublicHost('evil.example', mockLookup)
    expect(dnsGuard.ok).toBe(false)
    if (!dnsGuard.ok) {
      expect(dnsGuard.code).toBe(ERROR_CODE.WEB_FETCH_BLOCKED_URL)
    }
  })

  it('成功抓取并重定向到最终 URL', async () => {
    const mockFetch = vi
      .fn()
      .mockResolvedValueOnce({
        ok: false,
        status: 302,
        statusText: 'Found',
        headers: new Headers({ location: '/final' }),
        url: ''
      })
      .mockResolvedValueOnce({
        ok: true,
        status: 200,
        statusText: 'OK',
        headers: new Headers({ 'content-type': 'text/html; charset=utf-8' }),
        url: 'https://example.com/final',
        arrayBuffer: async () =>
          Buffer.from('<html><head><title>Final</title></head><body><p>Done</p></body></html>')
      })

    const out = await fetchWebPage(
      { url: 'https://example.com/start' },
      {
        fetchFn: mockFetch as unknown as typeof fetch,
        lookupFn: passthroughDns as never
      }
    )

    expect(mockFetch).toHaveBeenCalledTimes(2)
    expect(out.finalUrl).toBe('https://example.com/final')
    expect(out.title).toBe('Final')
    expect(out.content).toContain('Done')
    expect(out.extract).toBe('readable')
  })

  it('正文超过 maxChars 时标记 truncated', async () => {
    const mockFetch = vi.fn().mockResolvedValue({
      ok: true,
      status: 200,
      statusText: 'OK',
      headers: new Headers({ 'content-type': 'text/plain' }),
      url: 'https://example.com/plain.txt',
      arrayBuffer: async () => Buffer.from('abcdefghij')
    })

    const out = await fetchWebPage(
      { url: 'https://example.com/plain.txt', maxChars: 5, extract: 'raw' },
      {
        fetchFn: mockFetch as unknown as typeof fetch,
        lookupFn: passthroughDns as never
      }
    )

    expect(out.truncated).toBe(true)
    expect(out.content).toContain('[content truncated]')
    expect(out.content.length).toBeLessThanOrEqual(5 + '\n\n[content truncated]'.length)
  })

  it('HTTP 非 2xx 时抛出 WEB_FETCH_FAILED', async () => {
    const mockFetch = vi.fn().mockResolvedValue({
      ok: false,
      status: 404,
      statusText: 'Not Found',
      headers: new Headers(),
      url: 'https://example.com/missing',
      arrayBuffer: async () => Buffer.from('missing')
    })

    let error: unknown
    try {
      await fetchWebPage(
        { url: 'https://example.com/missing' },
        {
          fetchFn: mockFetch as unknown as typeof fetch,
          lookupFn: passthroughDns as never
        }
      )
    } catch (e) {
      error = e
    }

    expect(error).toBeInstanceOf(WebFetchError)
    expect((error as WebFetchError).code).toBe(ERROR_CODE.WEB_FETCH_FAILED)
  })

  it('webFetchPlugin 元数据为 READ 能力', () => {
    expect(webFetchPlugin.name).toBe('web_fetch')
    expect(webFetchPlugin.descriptor.kind).toBe('READ')
    expect(webFetchPlugin.descriptor.description).toContain('URL')
  })
})
