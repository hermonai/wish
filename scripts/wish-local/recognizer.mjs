/** Use only Glide's local speech library. No agent, screen, microphone or desktop commands. */
import { existsSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { recognize } from './voice-process.mjs'

const voice = new URL('../../../glide/.venv-voice/bin/python', import.meta.url)
const python = process.env.WISH_GLIDE_PYTHON || fileURLToPath(existsSync(voice) ? voice : new URL('../../../glide/.venv/bin/python', import.meta.url))
const program = `
import json, sys
from glide.audio.local_speech import MODELS, Model, downloaded
model = downloaded()
if not model:
    sys.exit(1)
if sys.argv[1] == 'check':
    print(json.dumps({"languages": list(MODELS[model].languages)}))
else:
    print(json.dumps({"text": Model(model).transcribe(sys.stdin.buffer.read(), 16000, sys.argv[2])}))
`
const invoke = (args, signal, pcm) => recognize(python, ['-I', '-c', program, ...args], signal, pcm)

export const provider = {
  info: { id: 'wish-local', name: 'Glide', location: 'host-local', languages: ['auto'] },
  async transcribe({ audio, language }, signal) {
    const start = performance.now()
    const { text } = await invoke(['transcribe', language], signal, audio.subarray(44))
    if (typeof text !== 'string') throw new Error('Invalid local transcript.')
    return { text, audioSeconds: (audio.length - 44) / 32000, inferenceSeconds: (performance.now() - start) / 1000 }
  },
}

/** Check local model availability without starting a recording or downloading anything. */
export async function checkVoice() {
  const { languages } = await invoke(['check'], AbortSignal.timeout(8000))
  if (!Array.isArray(languages)) throw new Error('No local speech model.')
  provider.info.languages = ['auto', ...languages]
}
