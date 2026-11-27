import { apiUrl } from '../../api/client'

export class AssistantUnavailable extends Error {}

// Public chat must not refresh or invalidate a staff session on a missing API.
export async function requestAssistant(message: string, history: { role: string; content: string }[], signal: AbortSignal) {
  const response = await fetch(apiUrl('/public/ai/chat'), {
    method: 'POST', headers: { 'Content-Type': 'application/json' }, signal,
    body: JSON.stringify({ message, history, agentMode: true }),
  })
  if ([404, 405, 501].includes(response.status)) throw new AssistantUnavailable()
  if (!response.ok) throw new Error('Assistant request failed')
  const result: unknown = await response.json()
  if (!result || typeof result !== 'object' || !('reply' in result) || typeof result.reply !== 'string' || !result.reply.trim()) throw new Error('Empty assistant reply')
  return result.reply.trim()
}
