/* eslint-disable @typescript-eslint/no-require-imports, @typescript-eslint/explicit-function-return-type -- Standalone Node fixture loaded by the test process. */
const readline = require('node:readline')
const { writeFileSync } = require('node:fs')

function runFixture({ stdin, stdout, mode, cancelMarker, exit, env = process.env }) {
  const sessionId = 'fixture-session'
  const input = readline.createInterface({ input: stdin })
  let promptId

  function send(message) {
    stdout.write(JSON.stringify({ jsonrpc: '2.0', ...message }) + '\n')
  }

  function update(text, owner = sessionId) {
    send({
      method: 'session/update',
      params: {
        sessionId: owner,
        update: { sessionUpdate: 'agent_message_chunk', content: { type: 'text', text } }
      }
    })
  }

  input.on('line', (line) => {
    const message = JSON.parse(line)
    const reply = (result) => send({ id: message.id, result })
    switch (message.method) {
      case 'initialize':
        if (mode === 'environment' && env.SAKI_TEST_PRIVATE_TOKEN) return exit(19)
        if (mode === 'bad-frame') {
          stdout.write('invalid frame\n')
          return
        }
        reply({
          protocolVersion: 1,
          agentCapabilities:
            mode === 'resume' ? { sessionCapabilities: { resume: {} } } : { loadSession: true }
        })
        break
      case 'session/new':
        if (mode === 'auth') {
          send({ id: message.id, error: { code: -32000, message: 'Authentication required' } })
          return
        }
        reply({ sessionId })
        break
      case 'session/load':
      case 'session/resume':
        if (message.params.sessionId !== sessionId) return exit(16)
        if (mode === 'resume' && message.method !== 'session/resume') return exit(17)
        update('replayed history')
        reply({})
        break
      case 'session/prompt':
        if (mode === 'exit') return exit(7)
        if (message.params.sessionId !== sessionId) return exit(18)
        promptId = message.id
        if (mode === 'cancel') {
          update('working')
          return
        }
        if (mode === 'permission') {
          send({
            id: 'permission-test',
            method: 'session/request_permission',
            params: {
              sessionId,
              options: [
                { optionId: 'yes', kind: 'allow_once' },
                { optionId: 'no', kind: 'reject_once' }
              ]
            }
          })
          return
        }
        update('foreign session', 'unrelated')
        update('Agent: ')
        update(message.params.prompt[0].text)
        reply({ stopReason: 'end_turn' })
        break
      case 'session/cancel':
        if (cancelMarker) writeFileSync(cancelMarker, message.params.sessionId)
        send({ id: promptId, result: { stopReason: 'cancelled' } })
        break
      default:
        if (message.id === 'permission-test') {
          update(message.result.outcome.optionId === 'no' ? 'declined' : 'unexpected grant')
          send({ id: promptId, result: { stopReason: 'end_turn' } })
        }
    }
  })

  return input
}

module.exports = { runFixture }

if (require.main === module) {
  runFixture({
    stdin: process.stdin,
    stdout: process.stdout,
    mode: process.argv[2],
    cancelMarker: process.argv[3],
    exit: (code) => process.exit(code)
  })
}
