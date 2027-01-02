import { spawn } from 'node:child_process'
import os from 'node:os'
import type { IncomingMessage, ServerResponse } from 'node:http'
import { defineConfig, type Plugin } from 'vite'
import react from '@vitejs/plugin-react'
import tailwindcss from '@tailwindcss/vite'

function toDisplayPath(absolute: string): string {
  const home = os.homedir()
  const normalized = absolute.replace(/\/+$/, '')
  if (normalized === home) {
    return '~'
  }
  if (normalized.startsWith(`${home}/`)) {
    return `~${normalized.slice(home.length)}`
  }
  return normalized
}

function run(command: string, args: string[]): Promise<{ code: number | null; stdout: string }> {
  return new Promise((resolve) => {
    const child = spawn(command, args)
    let stdout = ''
    child.stdout.on('data', (chunk: Buffer) => {
      stdout += chunk.toString()
    })
    child.on('error', () => resolve({ code: 1, stdout: '' }))
    child.on('close', (code) => resolve({ code, stdout }))
  })
}

async function chooseFolder(): Promise<string | null> {
  if (process.platform === 'darwin') {
    const result = await run('osascript', [
      '-e',
      'POSIX path of (choose folder with prompt "Ordner zum Indexieren wählen")',
    ])
    const absolute = result.stdout.trim()
    return result.code === 0 && absolute ? toDisplayPath(absolute) : null
  }

  if (process.platform === 'linux') {
    const result = await run('zenity', [
      '--file-selection',
      '--directory',
      '--title=Ordner zum Indexieren wählen',
    ])
    const absolute = result.stdout.trim()
    return result.code === 0 && absolute ? toDisplayPath(absolute) : null
  }

  return null
}

function localFolderPicker(): Plugin {
  const handler = (request: IncomingMessage, response: ServerResponse, next: () => void) => {
    if (request.url !== '/api/pick-folder') {
      next()
      return
    }
    if (request.method !== 'POST') {
      response.statusCode = 405
      response.end()
      return
    }
    void chooseFolder().then((folder) => {
      response.setHeader('Content-Type', 'application/json')
      response.end(JSON.stringify({ path: folder }))
    })
  }

  return {
    name: 'local-folder-picker',
    configureServer(server) {
      server.middlewares.use(handler)
    },
    configurePreviewServer(server) {
      server.middlewares.use(handler)
    },
  }
}

export default defineConfig({
  plugins: [localFolderPicker(), react(), tailwindcss()],
  server: {
    proxy: { '^/api/(models|chat|documents|index|mail|organisation)': 'http://127.0.0.1:8000' },
    port: 5173,
    strictPort: true,
    host: '127.0.0.1',
  },
})
