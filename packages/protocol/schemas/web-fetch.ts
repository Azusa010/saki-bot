import * as z from 'zod'
import { CapabilityFailure } from './host'

export const WebFetchExtractMode = z.enum(['readable', 'raw'])
export type WebFetchExtractMode = z.infer<typeof WebFetchExtractMode>

export const WebFetchParams = z.object({
  url: z.string().min(1),
  maxChars: z.number().int().min(500).max(200_000).optional().default(32_000),
  extract: WebFetchExtractMode.optional().default('readable'),
  timeoutMs: z.number().int().min(1_000).max(120_000).optional().default(30_000)
})
export type WebFetchParams = z.infer<typeof WebFetchParams>
export type WebFetchParamsInput = z.input<typeof WebFetchParams>

export const WebFetchResult = z.object({
  ok: z.literal(true),
  url: z.string(),
  finalUrl: z.string(),
  title: z.string(),
  content: z.string(),
  contentType: z.string().optional(),
  statusCode: z.number().int().optional(),
  truncated: z.boolean().optional(),
  extract: WebFetchExtractMode
})
export type WebFetchResult = z.infer<typeof WebFetchResult>

export const WebFetchOutcome = z.discriminatedUnion('ok', [WebFetchResult, CapabilityFailure])
export type WebFetchOutcome = z.infer<typeof WebFetchOutcome>