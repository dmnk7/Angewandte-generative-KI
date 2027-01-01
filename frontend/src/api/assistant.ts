import type { AssistantSettings, Attachment, ChatMessage } from '../types'
import { sleep } from '../lib/utils'
import { chat } from './backend'
import * as mock from './mock'

export async function askAssistant(
  question: string,
  settings: AssistantSettings,
  history: ChatMessage[],
  signal: AbortSignal,
  update: (text: string) => void,
  attachment?: Attachment,
  progress?: (message: string) => void,
) {
  if (!settings.demo) return chat(question, settings, history, signal, update, attachment, progress)

  const result = await mock.askAssistant(question, settings)
  const words = result.text.split(/(?<=\s)/)
  let partial = ''
  for (let index = 0; index < words.length; index += 2) {
    signal.throwIfAborted()
    partial += words.slice(index, index + 2).join('')
    update(partial)
    await sleep(24)
  }
  return result
}
