// Thinking continuity: whether a model reads the thinking its predecessor wrote. Pure: no `$`, no I/O.
//
// Contract: the answer comes from the model pair and the provider alone. The mod cannot see thinking. Messages carry
// role and text, and `input_transformations` needs a beta header Claude Code does not set. The table is the Anthropic
// preserved-thinking page for the 5.5 and 5.6 models:
//   - a model reads its own thinking
//   - no 5.5 model reads thinking from a stronger one, and no 5.5 model reads 5.6 thinking
//   - Opus reads Sonnet and Haiku of its own version, and Sonnet reads Haiku
//   - Opus 5.6 and Sonnet 5.6 read every 5.5 model, so Sonnet 5.6 reads Opus 5.5. Sonnet 5.6 does not read Opus 5.6
// The page now says a switch works the same on every platform. The mod still counts a move between models as kept on
// the Claude API and Google-managed Google Cloud only: elsewhere (Bedrock, Foundry, a gateway) it is assumed lost. A
// model outside the table is assumed lost too: the flag can hold a switch, and a hold costs less than lost reasoning.
// The API drops the blocks without an error and without a bill, and they stay in the history, so a return reads them
// again. A compaction ends all of this: thinking from before it is not carried forward, so the caller clears the flag.
import type { Family } from './types.ts'

export type Continuity = 'kept' | 'lost'

const MODEL = /(opus|sonnet|haiku)-5-([56])/i
export const STRENGTH: Record<Family, number> = { haiku: 0, sonnet: 1, opus: 2 }
const READS_WEAKER = ['anthropic', 'vertex']

export function continuity(from: string, to: string, provider: string): Continuity {
  if (from === to) return 'kept'
  const [, fromName, fromVersion] = MODEL.exec(from) ?? []
  const [, toName, toVersion] = MODEL.exec(to) ?? []
  if (!fromName || !toName) return 'lost'
  const f = fromName.toLowerCase() as Family
  const t = toName.toLowerCase() as Family
  if (f === t && fromVersion === toVersion) return 'kept'
  const reads = fromVersion === toVersion ? STRENGTH[t] > STRENGTH[f] : fromVersion === '5' && toVersion === '6'
  return reads && READS_WEAKER.includes(provider) ? 'kept' : 'lost'
}

// observedDrop reads what a prompt lost on arrival at a new model: the last prefix plus its output, minus the new
// prefix. New input in the same request counts against it, so this is a lower bound.
export function observedDrop(prefix: number, output: number, arrived: number): number {
  return Math.max(0, prefix + output - arrived)
}

// noteDrop keeps the tokens dropped since each family last ran. The family that ran starts over at zero.
export function noteDrop(dropped: Partial<Record<Family, number>>, ran: Family, tokens: number): Partial<Record<Family, number>> {
  const out: Partial<Record<Family, number>> = {}
  for (const f of ['haiku', 'sonnet', 'opus'] as Family[]) {
    const total = f === ran ? 0 : (dropped[f] ?? 0) + tokens
    if (total > 0) out[f] = total
  }
  return out
}

// addedSince is the turns a returning model's cache lacks. The running prefix can be shorter than the held one after a
// drop, so the gap between them hides new turns until the dropped tokens are added back.
export function addedSince(prefix: number, held: number, dropped = 0): number {
  return Math.max(0, prefix + dropped - held)
}
