import test from 'node:test'
import assert from 'node:assert/strict'
import { mkdtemp, rm, readFile, writeFile, mkdir } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { createRequire } from 'node:module'
import { pathToFileURL } from 'node:url'
import { Context } from '@deepseek-ai/cordis'
import { ToolRuntime } from '@deepseek-ai/dsh-tools'
import { SystemPrompt, renderPrompt } from '@deepseek-ai/dsh-system-prompt'
import { installTeamCapabilities, TEAM_MEMBER_PROMPT } from '../lib/capabilities.js'
import { TEAM_TOOL_NAMES, MEMBER_TOOL_NAMES } from '../lib/tool-names.js'
import { usageSectionText } from '../lib/index.js'
import { formatProfilesForPrompt } from '../lib/profiles.js'
import { registerAgentTeamsTools } from '../lib/tools.js'
import { createTeamDir, archiveTeamDir, recordRetiredMemberIds } from '../lib/state.js'

const requireTools = createRequire(import.meta.resolve('@deepseek-ai/dsh-tools'))
const { ToolStep } = await import(pathToFileURL(requireTools.resolve('@deepseek-ai/dsh-tools/pipeline')).href)
const requireDsh = createRequire(import.meta.resolve('@deepseek-ai/dsh/package.json'))
const requireBase = createRequire(requireDsh.resolve('@deepseek-ai/dsh-base/package.json'))
const { ToolResultPruner } = await import(pathToFileURL(requireBase.resolve('@deepseek-ai/dsh-compaction-tool-result-pruner')).href)
const nativeExecutor = await import(pathToFileURL(requireBase.resolve('@deepseek-ai/dsh-tool-registry-native')).href)
const ptcExecutor = await import(pathToFileURL(requireBase.resolve('@deepseek-ai/dsh-tool-registry-ptc')).href)
async function mountCodeRuntime(host, workspace) {
  const fibers = []
  const load = async (name, config) => {
    const module = await import(pathToFileURL(requireBase.resolve('@deepseek-ai/dsh-' + name)).href)
    const fiber = host.plugin(module.default ?? module.NodePtcRuntime, config)
    fibers.push(fiber)
    await fiber.await()
  }
  try {
    let modern = false
    try { requireBase.resolve('@deepseek-ai/dsh-ptc-runtime-node'); modern = true } catch {}
    if (modern) {
      await load('session-projection')
      let hasWorkingDirectory = false
      try { requireBase.resolve('@deepseek-ai/dsh-working-directory'); hasWorkingDirectory = true } catch {}
      if (hasWorkingDirectory) await load('working-directory')
      await load('fs-local')
      await load('subprocess-local')
      await load('sandbox-local')
      await load('sandbox-policy', { mode: 'danger-full-access', workspaceRoot: workspace })
      await load('ptc-runtime-node', { timeoutMs: 10000, maxOutputBytes: 1048576, maxOldGenerationSizeMb: 128 })
    } else await load('code-runtime-worker-thread', { computeMs: 3000, maxWallMs: 10000, maxOutputBytes: 1048576, maxOldGenerationSizeMb: 128 })
    return { dispose: async () => { for (const fiber of fibers.reverse()) await fiber.dispose() } }
  } catch (error) { for (const fiber of fibers.reverse()) await fiber.dispose(); throw error }
}
const { createScope } = await import(pathToFileURL(requireTools.resolve('@deepseek-ai/dsh-scope')).href)

function assertCaptainProtocol(system) {
  for (const rule of [/the user's goal as description/, /attempt_id/, /never approve in that planning turn/i, /Never approve your own implementation/, /depend on a failed task/, /Resume only on a later explicit user request/]) assert.match(system, rule)
}

test('stable tool presentation uses real scoped registry and prompt assembly', async t => {
  const workspace = await mkdtemp(join(tmpdir(), 'agent-teams-capabilities-'))
  const stateRoot = join(workspace, '.agent-teams')
  const host = new Context()
  host.provide('sessionProjections', { register: () => ({ stateOf: () => null }) })
  const prompt = host.plugin(SystemPrompt, { includeHarnessIdentity: false })
  await prompt.await()
  const tools = host.plugin(ToolRuntime)
  await tools.await()
  const executor = host.plugin(nativeExecutor)
  await executor.await()
  const worker = await mountCodeRuntime(host, workspace)
  const agents = []
  const scopes = []
  const noop = () => {}
  const definitions = []
  let owned
  registerAgentTeamsTools({
    on: () => noop, effect: setup => setup(), logger: { warn: noop, debug: noop },
    tools: { register: definition => definitions.push(definition) },
    agents: { get: id => agents.find(agent => agent.id === id) },
    subagents: {
      followup: async () => {}, registerContinuableSetup: () => noop,
      async startContinuable() { assert.fail('能力展示测试不应创建成员会话') },
    },
  }, { stateDir: '.agent-teams', memberProvider: 'spawn', memberMaxDepth: 1, maxMembers: 8, profiles: {} })
  for (const tool of definitions) {
    assert.equal(tool.host, 'independent', tool.name)
    assert.equal(tool.environment, 'independent', tool.name)
  }
  const business = host.plugin({ inject: ['tools'], apply(ctx) {
    owned = ctx
    for (const definition of definitions) ctx.tools.register(definition)
    ctx.provide('agents', { list: () => agents })
  } })
  await business.await()
  const createAgent = (id, parentSession, events = []) => {
    events = events.map((event, seq) => ({ ...event, seq }))
    const agent = { id, status: 'idle', session: { header: { cwd: workspace, parentSession, seedLength: 0 }, events,
      inheritedEventCount: 0, get seq() { return events.length },
      snapshotEvents: () => events.slice(), eventAt: seq => events[seq],
      append(type, data) { const event = { seq: events.length, type, data }; events.push(event); return event },
    } }
    const scope = createScope(owned, agent)
    agent.ctx = scope.ctx
    agents.push(agent)
    scopes.push(scope)
    return agent
  }
  const a = createAgent('captain-a'), b = createAgent('ordinary-b')
  const pendingMembers = new Set()
  const core = usageSectionText(TEAM_TOOL_NAMES.join(', '), formatProfilesForPrompt({ demo: { taskPlanning: 'captain', members: [{ name: 'reviewer' }], protocol: 'Review prepared work independently.' } }))
  const options = { stateDir: '.agent-teams', isPendingMember: agent => pendingMembers.has(agent.id), captainPrompt: () => core }
  const plugin = { inject: ['tools', 'systemPrompt', 'agents'], apply(ctx) { installTeamCapabilities(ctx, options) } }
  let fiber = host.plugin(plugin)
  await fiber.await()
  const assemble = agent => host.systemPrompt.assemble({ agent, scope: agent })
  const names = async agent => (await assemble(agent)).tools.map(tool => tool.name)
  const dispatchTool = async (agent, name, args = {}, signal = new AbortController().signal, extra = {}) => {
    const batch = await host.tools.execute({ calls: [{ id: name + '-test', name, arguments: args }], agent, signal, ...extra })
    return batch.results[0].result
  }
  const execute = (agent, name, args = {}, signal = new AbortController().signal) => dispatchTool(agent, name, args, signal)
  const captainNames = [...TEAM_TOOL_NAMES].sort()
  const header = async agent => { const assembled = await assemble(agent); return JSON.stringify({ system: renderPrompt(assembled), tools: assembled.tools }) }
  const initialHeader = await header(a)
  const team = { id: 'saved', name: 'Saved', captainSessionId: a.id, createdAt: 1, members: [], tasks: [], taskSeq: 0, phase: 'staged' }
  try {
    await t.test('first request keeps all tools and the complete fixed captain protocol', async () => {
      assert.deepEqual(await names(a), captainNames)
      assertCaptainProtocol(renderPrompt(await assemble(a)))
      assert.equal((await names(a)).length, 14)
      assert.equal(host.tools.get('agent_teams_open', a), undefined)
      assert.doesNotMatch(renderPrompt(await assemble(a)), /agent_teams_open/)
      t.diagnostic(JSON.stringify({ role: 'captain-idle', profiles: ['demo'], promptBytes: Buffer.byteLength(renderPrompt(await assemble(a))), schemaBytes: Buffer.byteLength(JSON.stringify((await assemble(a)).tools)) }))
    })
    await t.test('cancelled and invalid business calls preserve the header', async () => {
      const controller = new AbortController()
      controller.abort()
      assert.equal((await execute(a, 'agent_teams_status', {}, controller.signal)).isError, true)
      const invalid = await execute(a, 'agent_teams_create', { name: 'Invalid', profile: 'missing', approval: 'required' })
      assert.equal(invalid.isError, true)
      assert.match(JSON.stringify(invalid), /unknown AgentTeams profile/)
      assert.equal(await header(a), initialHeader)
    })
    await t.test('user restrictions remain authoritative while fixed profile metadata stays visible', async () => {
      const userDeny = a.ctx.tools.restrict({ deny: ['agent_teams_delete'] })
      try {
        assert.ok((await names(a)).includes('agent_teams_create'))
        assert.ok(!(await names(a)).includes('agent_teams_delete'))
        assert.deepEqual(await names(b), captainNames)
        assert.match(renderPrompt(await assemble(a)), /demo \(1 member, captain planning\): Review prepared work independently/)
        assertCaptainProtocol(renderPrompt(await assemble(a)))
        assert.equal(await header(b), initialHeader)
      } finally { userDeny() }
      assert.equal(await header(a), initialHeader)
    })
    await t.test('the original tool allowlist can directly create and archive', async () => {
      const legacy = createAgent('legacy-captain')
      host.emit('agent/session-start', { agent: legacy, source: 'startup' })
      const restore = legacy.ctx.tools.restrict({ allow: [...TEAM_TOOL_NAMES] })
      try {
        assert.deepEqual((await names(legacy)).sort(), [...TEAM_TOOL_NAMES].sort())
        assert.equal(host.tools.get('agent_teams_open', legacy), undefined)
        assertCaptainProtocol(renderPrompt(await assemble(legacy)))
        for (const name of ['agent_teams_create', 'agent_teams_delete']) {
          const result = await dispatchTool(legacy, name, name === 'agent_teams_create' ? { name: 'Legacy', approval: 'required' } : {})
          assert.equal(result.isError, false, JSON.stringify(result))
        }
        assertCaptainProtocol(renderPrompt(await assemble(legacy)))
      } finally { restore() }
    })
    await t.test('status reports halted work without replacing or resuming it', async () => {
      await createTeamDir(stateRoot, { ...team, phase: 'running', halted: true })
      const file = join(stateRoot, team.id, 'team.json')
      const before = await readFile(file, 'utf8')
      const first = await execute(a, 'agent_teams_status'), second = await execute(a, 'agent_teams_status')
      assert.equal(first.isError, false, JSON.stringify(first))
      assert.equal(second.isError, false, JSON.stringify(second))
      assert.equal(first.value.team_id, team.id)
      assert.equal(first.value.halted, true)
      assert.equal(await readFile(file, 'utf8'), before)
      assert.equal(await header(a), initialHeader)
    })
    await t.test('duplicate creation directs the captain to reuse the existing team without changing it', async () => {
      const file = join(stateRoot, team.id, 'team.json')
      const before = await readFile(file, 'utf8')
      const result = await execute(a, 'agent_teams_create', { name: 'Replacement', approval: 'required' })
      assert.equal(result.isError, true, JSON.stringify(result))
      assert.match(JSON.stringify(result), /Use agent_teams_status and continue the existing team/)
      assert.match(JSON.stringify(result), /Do not delete and recreate it merely to continue work/)
      assert.equal(await readFile(file, 'utf8'), before)
      assert.equal((await execute(a, 'agent_teams_status')).value.team_id, team.id)
      assert.equal(await header(a), initialHeader)
    })
    await t.test('fresh child is restricted to member tools before its id has been persisted', async () => {
      pendingMembers.add('child')
      const member = createAgent('child', a.id, [{ type: 'subagent/descriptor', data: {
        version: 3, mode: 'continuable', provider: 'spawn', label: 'agent-teams:saved:worker', agentProvider: 'fake', agentModel: 'fake',
      } }])
      host.emit('agent/session-start', { agent: member, source: 'startup' })
      pendingMembers.delete('child')
      assert.deepEqual((await names(member)).sort(), [...MEMBER_TOOL_NAMES].sort())
      assert.equal(renderPrompt(await assemble(member)), TEAM_MEMBER_PROMPT)
      assert.equal(host.tools.get('agent_teams_open', member), undefined)
      assert.equal(host.tools.get('agent_teams_approve', member), undefined)
      assert.ok(Buffer.byteLength(TEAM_MEMBER_PROMPT) < 600)
      t.diagnostic(JSON.stringify({ role: 'member', promptBytes: Buffer.byteLength(TEAM_MEMBER_PROMPT), schemaBytes: Buffer.byteLength(JSON.stringify((await assemble(member)).tools)) }))
    })
    await t.test('an ordinary subagent label cannot impersonate durable or pending membership', async () => {
      const child = createAgent('ordinary-child', a.id, [{ type: 'subagent/descriptor', data: {
        version: 3, mode: 'continuable', provider: 'spawn', label: 'agent-teams:saved:worker', agentProvider: 'fake', agentModel: 'fake',
      } }])
      host.emit('agent/session-start', { agent: child, source: 'startup' })
      assert.deepEqual(await names(child), captainNames)
    })
    await t.test('a retired member remains restricted to member operations on cold resume', async () => {
      await recordRetiredMemberIds(stateRoot, ['retired-child'])
      const child = createAgent('retired-child', a.id)
      host.emit('agent/session-start', { agent: child, source: 'resume' })
      assert.deepEqual((await names(child)).sort(), [...MEMBER_TOOL_NAMES].sort())
    })
    await t.test('supported PTC presentation modes keep the operation SDK stable after status', async () => {
      const ptcAgent = createAgent(a.id)
      const ptcFiber = ptcAgent.ctx.plugin(ptcExecutor)
      await ptcFiber.await()
      try {
        const toolStep = ToolStep.capture(host.tools, ptcAgent)
        const assembly = await host.systemPrompt.assemble({ agent: ptcAgent, scope: ptcAgent, toolStep })
        const sdk = assembly.sections.find(section => section.name === 'tools:sdk').text
        assert.doesNotMatch(sdk, /agent_teams_open/)
        for (const name of TEAM_TOOL_NAMES) assert.ok(sdk.includes(name), name)
        const before = await header(ptcAgent)
        const batch = await host.tools.execute({
          calls: [{ id: 'run_code-sdk-test', name: 'run_code', arguments: { code: 'await tools.agent_teams_status({});', description: 'Read current team state' } }],
          agent: ptcAgent,
          toolStep,
          signal: new AbortController().signal,
        })
        const result = batch.results[0].result
        assert.equal(result.isError, false, JSON.stringify(result))
        assert.equal(await header(ptcAgent), before)
      } finally { await ptcFiber.dispose() }
    })
    await t.test('real run_code may discard status output without losing operating rules', async () => {
      const ptcAgent = createAgent(a.id)
      const ptcFiber = ptcAgent.ctx.plugin(ptcExecutor)
      await ptcFiber.await()
      try {
        const before = await header(ptcAgent)
        const toolStep = ToolStep.capture(host.tools, ptcAgent)
        const batch = await host.tools.execute({
          calls: [{ id: 'run_code-discard-test', name: 'run_code', arguments: { code: 'await tools.agent_teams_status({});\ninspect("STATUS_OUTPUT_DISCARDED");', description: 'Inspect current team without returning the result' } }],
          agent: ptcAgent,
          toolStep,
          signal: new AbortController().signal,
        })
        const result = batch.results[0].result
        assert.equal(result.isError, false, JSON.stringify(result))
        assert.match(JSON.stringify(result.content), /STATUS_OUTPUT_DISCARDED/)
        assert.doesNotMatch(JSON.stringify(result.content), /attempt_id|captain protocol/)
        assert.ok(ptcAgent.session.events.some(event => event.type === 'tool/ptc-dispatch' && event.data.name === 'agent_teams_status'))
        assertCaptainProtocol(renderPrompt(await assemble(ptcAgent)))
        assert.equal(await header(ptcAgent), before)
      } finally { await ptcFiber.dispose() }
    })
    await t.test('HMR removes old masks and restores persisted participants in existing scopes', async () => {
      await fiber.dispose()
      assert.equal(host.tools.get('agent_teams_open', b), undefined)
      assert.equal((await names(b)).length, 14)
      assert.doesNotMatch(renderPrompt(await assemble(b)), /AgentTeams captain protocol/)
      fiber = host.plugin(plugin)
      await fiber.await()
      assert.equal((await names(a)).length, 14)
      assert.deepEqual(await names(b), captainNames)
      assertCaptainProtocol(renderPrompt(await assemble(b)))
      assert.equal(await header(b), initialHeader)
      const retired = agents.find(agent => agent.id === 'retired-child')
      assert.deepEqual((await names(retired)).sort(), [...MEMBER_TOOL_NAMES].sort())
      assert.equal(renderPrompt(await assemble(retired)), TEAM_MEMBER_PROMPT)
    })
    await t.test('a cold captain loads its durable role before its first request', async () => {
      const cold = createAgent(a.id)
      host.emit('agent/session-start', { agent: cold, source: 'resume' })
      assert.equal((await names(cold)).length, 14)
      assert.equal(await header(cold), initialHeader)
      // This new Agent has no historical tool calls. Persisted work is
      // still directly addressable through the original business tools.
      assert.equal(cold.session.events.length, 0)
      const result = await dispatchTool(cold, 'agent_teams_status', {})
      assert.equal(result.isError, false, JSON.stringify(result))
      assert.match(JSON.stringify(result.content), /Saved/)
      assertCaptainProtocol(renderPrompt(await assemble(cold)))
    })
    await t.test('archive and idle preserve the original captain prefix', async () => {
      await archiveTeamDir(stateRoot, team.id)
      assert.equal((await names(a)).length, 14)
      host.emit('agent/status', { agent: a, status: 'idle' })
      assert.deepEqual(await names(a), captainNames)
    })
    await t.test('create, status and archive preserve the prefix in native and nested dispatch', async () => {
      for (const nested of [false, true]) {
        assert.equal(await header(a), initialHeader)
        const exec = name => dispatchTool(a, name, name === 'agent_teams_create' ? { name: 'Saved', description: 'Preserve the requested goal', approval: 'required' } : {}, new AbortController().signal, nested ? { parent: {} } : {})
        for (const name of ['agent_teams_create', 'agent_teams_status', 'agent_teams_delete']) {
          const result = await exec(name)
          assert.equal(result.isError, false, JSON.stringify(result))
          assert.equal(await header(a), initialHeader)
        }
        assert.equal((await exec('agent_teams_status')).isError, true, 'Archived work is no longer an active team')
        host.emit('agent/status', { agent: a, status: 'idle' })
        assert.deepEqual(await names(a), captainNames)
        assert.equal(await header(a), initialHeader)
      }
    })
    await t.test('even aggressive host result pruning cannot remove the system protocol', async () => {
      const pruner = new ToolResultPruner(new Context(), { thresholdChars: 128, headChars: 16, tailChars: 16 })
      const rendered = [{ type: 'text', text: 'x'.repeat(256) + core + 'y'.repeat(256) }]
      const pruned = pruner.pruneContent(rendered)
      assert.ok(pruned, 'the real host pruner must actually remove content')
      assert.doesNotMatch(JSON.stringify(pruned), /attempt_id|captain protocol/)
      assertCaptainProtocol(renderPrompt(await assemble(b)))
      assert.equal(await header(b), initialHeader)
    })
    await t.test('read failure leaves the fixed header intact', async () => {
      await mkdir(join(stateRoot, 'broken'))
      await writeFile(join(stateRoot, 'broken/team.json'), '{broken')
      assert.equal((await execute(b, 'agent_teams_status')).isError, true)
      assert.deepEqual(await names(b), captainNames)
    })
  } finally {
    await fiber.dispose()
    for (const scope of scopes.reverse()) await scope.dispose()
    await business.dispose(); await tools.dispose(); await worker.dispose(); await prompt.dispose()
    await rm(workspace, { recursive: true, force: true })
  }
})
