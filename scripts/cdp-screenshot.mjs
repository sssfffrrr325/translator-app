import { writeFile } from 'node:fs/promises'

const output = process.argv[2]
if (!output) throw new Error('Output path is required')

const targets = await (await fetch('http://127.0.0.1:9222/json/list')).json()
const target = targets.find((item) => item.type === 'page')
if (!target) throw new Error('No WebView page target found')

const socket = new WebSocket(target.webSocketDebuggerUrl)
await new Promise((resolve, reject) => {
  socket.addEventListener('open', resolve, { once: true })
  socket.addEventListener('error', reject, { once: true })
})

const response = await new Promise((resolve, reject) => {
  const timer = setTimeout(() => reject(new Error('CDP timeout')), 15000)
  socket.addEventListener('message', (event) => {
    const message = JSON.parse(event.data)
    if (message.id !== 1) return
    clearTimeout(timer)
    if (message.error) reject(new Error(message.error.message))
    else resolve(message.result)
  })
  socket.send(
    JSON.stringify({
      id: 1,
      method: 'Page.captureScreenshot',
      params: {
        format: 'png',
        captureBeyondViewport: false,
      },
    }),
  )
})
socket.close()
await writeFile(output, Buffer.from(response.data, 'base64'))
console.log(output)
