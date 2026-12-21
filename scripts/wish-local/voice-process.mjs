/** Run one local recognizer. Wait for exit on cancellation before releasing its audio. */
import { spawn } from 'node:child_process'
import { homedir } from 'node:os'
import { isAbsolute } from 'node:path'

/**
 * Invoke a trusted local program without passing model credentials or shell configuration.
 * @param {string} executable Absolute path to the configured executable.
 * @param {string[]} args Fixed command and validated options.
 * @param {AbortSignal} signal Recording lifetime.
 * @param {Uint8Array} [audio] Optional input on stdin.
 * @returns {Promise<object>} Recognizer JSON without diagnostic output.
 */
export async function recognize(executable, args, signal, audio) {
  signal.throwIfAborted()
  if (!isAbsolute(executable)) throw new Error('Voice requires an absolute executable path.')
  return new Promise((resolve, reject) => {
    const child = spawn(executable, args, {
      env: { HOME: homedir(), PATH: '/usr/bin:/bin', HF_HUB_OFFLINE: '1', LANG: 'en_US.UTF-8' },
      stdio: ['pipe', 'pipe', 'ignore'],
    })
    let failed = false
    let output = ''
    const stop = () => {
      failed = true
      child.kill('SIGKILL')
    }
    const timer = setTimeout(stop, 90000)
    signal.addEventListener('abort', stop, { once: true })
    child.once('error', () => { failed = true })
    child.stdin.on('error', stop)
    child.stdout.setEncoding('utf8')
    child.stdout.on('data', chunk => {
      if (output.length + chunk.length > 65536) stop()
      else output += chunk
    })
    child.once('close', code => {
      clearTimeout(timer)
      signal.removeEventListener('abort', stop)
      if (signal.aborted) return reject(signal.reason)
      if (!failed && code === 0) {
        try { return resolve(JSON.parse(output)) } catch (_malformed) { /* The rejection below covers it without exposing a partial transcript or stderr. */ }
      }
      reject(new Error('Local speech recognition unavailable. Check the executable and installed model.'))
    })
    child.stdin.end(audio)
  })
}
