/**
 * AgentTeams for DeepSeek Harness.
 *
 * A host-plane plugin that registers the `agent_teams_*` tools and one usage
 * agent-scoped usage section. Each session keeps a stable tool set and core
 * instructions. Existing business tools cover the complete team lifecycle.
 * After installation any session can
 * run multi-agent teamwork through natural language (e.g. "use AgentTeams to research X"):
 * the model creates a team (it becomes the captain), spawns members as
 * durable continuable subagents, breaks the goal into tasks with
 * dependencies, wakes members with messages, relays reports, and collects
 * results.
 *
 * Installation (bundle): `dsh plugin --profile <name> add dsh-agent-teams-fish`
 * (or a local path). The bundle patch mounts this plugin row into the host
 * composition; the tools register into the shared `tools` registry and the
 * usage section into the global system prompt, so the plugin needs no realm.
 *
 * @module dsh-agent-teams
 */
import z from '@deepseek-ai/schemastery';
import { createUserMessage } from '@deepseek-ai/dsh-llm';
import { haltTeamWork, stagedPlanApprovedContext, registerAgentTeamsTools, } from "./tools.js";
import { installAgentTeamsGestureBoundary, registerAgentTeamsCommand } from "./command.js";
import { join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { collectArchivedTeamsActivity, collectTeamsActivity } from "./snapshot.js";
import { findTeamByCaptain, readTeam } from "./state.js";
import { listHostModelCatalog } from "./members.js";
import { RuntimeControlError } from "./runtime-control.js";
import { leadIdentityOfAsync } from "./lineage.js";
import { formatProfilesForPrompt } from "./profiles.js";
import { parseToolPolicies } from "./tool-policies.js";
import { installTeamCapabilities } from "./capabilities.js";
import { agentTeamsSource, memberModelSelectionPolicy, observedSessionFormatVersion } from "./harness-compat.js";
import { TEAM_TOOL_NAMES } from "./tool-names.js";
import { artworkCandidates, findCustomArtwork, findPackagedArtwork } from "./artwork-source.js";
import { authenticatedWebRoutes, readJsonRequest, RequestBodyError, writeJsonWithEtag } from "./web-routes.js";
/** Web-server service key candidates, newest first. */
const WEB_SERVER_KEYS = ['webServer', 'httpServer'];
/** Workspace registry service key candidates, newest first. */
const WORKSPACE_KEYS = ['workspaceRegistry', 'workspace'];
/** Resolve the optional native team-mode service without requiring injection. */
export function nativeTeamMode(ctx) {
    // The native team-mode service is optional (older Hosts do not mount it), so
    // it is intentionally not in `inject`. Reading `ctx.agentTeams` directly
    // throws "cannot get property ... without inject" during tool-availability
    // resolution; `ctx.get` is the inject-free lookup for optional services.
    let get;
    try {
        get = ctx.get;
    }
    catch {
        // A context with a guarded property trap still must not break tool assembly.
        return undefined;
    }
    return typeof get === 'function'
        ? get.call(ctx, 'agentTeams')
        : undefined;
}
export const name = 'agent-teams';
export const inject = ['tools', 'llm', 'subagents', 'systemPrompt', 'agents'];
// `z.object()` has an implicit `{}` default in Schemastery.  Fallback routes
// are optional, so model absence explicitly; otherwise a missing route is
// validated as an empty object and fails on the required provider/model keys.
const fallbackRouteConfig = z.union([
    z.object({ provider: z.string().required(), model: z.string().required() }),
    z.const(undefined),
]);
// Same Schemastery defaulting trap for a tool policy: an `allow`-only policy
// would materialize `deny: []` and fail a `.min(1)` on an absent list. Model
// each accepted combination explicitly, so a policy that declares only one
// side stays valid while an empty side is still rejected.
const toolPolicyConfig = z.union([
    z.object({ allow: z.array(z.string()).min(1).required(), deny: z.const(undefined) }),
    z.object({ allow: z.const(undefined), deny: z.array(z.string()).min(1).required() }),
    z.object({ allow: z.array(z.string()).min(1).required(), deny: z.array(z.string()).min(1).required() }),
]);
export const Config = z.object({
    stateDir: z.string().default('.agent-teams'),
    memberProvider: z.string().default('spawn'),
    // Optional: when absent, the member route comes from the official subagent
    // policy (or the captain's current route when no policy was captured).
    memberModel: z.union([z.string(), z.const(undefined)]),
    memberLlmProvider: z.union([z.string(), z.const(undefined)]),
    executionPrompt: z.string(),
    fallback: fallbackRouteConfig,
    profiles: z.dict(z.object({
        description: z.string(),
        protocol: z.string(),
        executionPrompt: z.string(),
        fallback: fallbackRouteConfig,
        members: z.array(z.object({
            name: z.string().required(),
            role: z.string(),
            provider: z.string(),
            model: z.string(),
            reasoning_effort: z.string(),
            executionPrompt: z.string(),
            fallback: fallbackRouteConfig,
            // Owner-declared tool-policy id this profile member selects (#59).
            tool_policy: z.string(),
        })).min(1).required(),
        taskPlanning: z.union([z.const('captain'), z.const('seed')]),
        reviewPolicy: z.object({
            requirementsMinRounds: z.natural().min(1),
            requirementsMaxRounds: z.natural().min(1),
            codeMaxRounds: z.natural().min(1),
            maxRepairAttempts: z.natural().min(1),
            requiredReviewers: z.array(z.string()),
        }),
        tasks: z.array(z.object({
            id: z.string().required(),
            subject: z.string().required(),
            description: z.string(),
            assignee: z.string(),
            dependencies: z.array(z.string()),
        })),
    })).default({}),
    toolPolicies: z.dict(toolPolicyConfig).default({}),
    memberMaxDepth: z.natural().default(0),
    maxMembers: z.natural().min(1).default(8),
    promptSectionOrder: z.natural().default(117),
    slashCommand: z.boolean().default(true),
    artworkDir: z.string(),
});
/** The model-facing usage policy: when and how to drive AgentTeams. */
export function usageSectionText(toolNames, profilesText = '') {
    return `AgentTeams captain protocol:
1. Inspect current team state when needed, using agent_teams_status. Continue existing work without duplicating its roster/tasks. Create only when no current team exists, with the user's goal as description and approval="required"; automatic approval requires an explicit request to run immediately. Staged plans never spawn or schedule work.
2. Add each needed role once; members inherit your model route unless another is requested/needed. A requested profile goes to create({profile}); it supplies its roster. Seed profiles also supply tasks; captain-planning profiles require your DAG. Do not duplicate either. A member may also select one owner-declared tool policy by id (tool_policy on add_member, a plan member, or a profile member): it is the only way to change which global tools that member sees and may invoke, and you can never pass raw allow/deny lists.
3. Build the complete smallest useful DAG while staged. For an ordinary research/audit plan, pass the roster and dependency graph together in create({plan:{members,tasks}}) to avoid repeated setup rounds. Every task needs a subject; pass kind and assignee explicitly when the plan specifies them. Titles, descriptions and member roles do not set these fields. Dependencies represent prerequisites. Give every required contributor a task or explicit message. Present the plan and end your turn for review; never approve in that planning turn. Approve only after a later explicit user approval or the Web action.
4. Respect Web approve/return/discard control messages. On return, ask what to change before editing; after the answer, use one atomic agent_teams_edit_plan batch (edit downstream references before removals), summarize and await review again. Never inspect or edit .agent-teams state files or plugin source code to revise plans. Discard does not authorize a replacement.
5. The scheduler dispatches ready tasks after approval. Delegate; do not duplicate slow work or send messages merely to start a stage. Handle reports/user work, then yield when waiting is all that remains: reports wake you automatically. Use status after a delivery or user request, never busy-poll or wait for unassigned members.
6. Tasks carry attempt_id capabilities. Use the current attempt_id; stale means ownership changed. Pause members only on explicit request; later guidance via send_message continues that same attempt. Retry, transfer or take over through reassign_task first; it revokes the old attempt and waits for quiescence. Prefer a member. Captain implementation/review takeover requires a user request. Every takeover is one ready task at a time, finished in this turn; never yield with captain-owned work open.
7. In a running team, correct never-started pending tasks with edit_plan update_task; preserve dependency and ownership contracts instead of cancelling and recreating the graph. A captain can cancel a never-started pending task directly. Active attempts still require reassign_task. Quality kinds (requirements, implementation, verification, review, repair, integration) require objective + acceptance; implementation/repair also require inScope + verify. Derive paths/commands from the workspace/profile, never assume src/ or pnpm test. Review/requirements complete only with verdict=pass; needs_revision/reject fail with findings. Never approve your own implementation or ask for a deliberate failure. When a quality contract itself is wrong (a verify command that cannot pass, an inScope that forbids the file the objective requires), fix it with agent_teams_amend_task — captain-only, non-terminal tasks only, frozen after a passing review, and every amendment is recorded in the task's revisions ledger — instead of letting the worker dead-lock or game the gate.
8. When full quality mode is requested: requirements → implementation → verification → review → integration. Plan the entire DAG while staged, including implementation before requirements finishes and integration depending on review round 1. Failed review automatically adds repair + next review and rewires pending downstream gates. Do not recreate this loop, omit integration or depend on a failed task. Review acceptance judges the latest implementation. Do not put smoke-test scripts into task instructions.
9. Halted means the user stopped work (including the captain turn). Resume only on a later explicit user request with a reason, via agent_teams_resume or create_task({resume:true,resumeReason}); creating tasks alone never resumes. Escalated means the review loop hit its limit, not a halt. Deployment requires explicit user confirmation.
10. Wait for all required tasks to be terminal and members idle/ready, present results, then delete/archive unless the user wants to continue. Never discard unfinished work without authorization.
Tools: ${toolNames}${profilesText === '' ? '' : `\n\n${profilesText}`}`;
}
/**
 * Resolve one artwork request into the bytes and media type to serve.
 *
 * Extracted from the HTTP handler so the degradation chain, the media type and
 * the cache policy stay assertable without a live web server.
 * @param name - requested artwork slug; foreign or unknown names resolve to undefined.
 * @param options - the bundled artwork directory plus the optional custom override.
 * @returns the response to serve, or undefined when nothing matched.
 */
export async function resolveArtwork(name, options) {
    const candidates = artworkCandidates(name);
    if (candidates.length === 0)
        return undefined;
    let data;
    let contentType;
    let fromCustom = false;
    if (options.customArtDir !== undefined) {
        for (const candidate of candidates) {
            const hit = await findCustomArtwork(options.customArtDir, candidate);
            if (hit !== undefined) {
                data = hit.data;
                contentType = hit.contentType;
                fromCustom = true;
                break;
            }
        }
    }
    if (data === undefined) {
        for (const candidate of candidates) {
            // The bundle may ship a member/leader candidate under another accepted
            // extension (the `-full` preview family is WebP); probe like the custom
            // directory does so one request answers every encoding of the same stem.
            const hit = await findPackagedArtwork(options.artDir, candidate);
            if (hit !== undefined) {
                data = hit.data;
                contentType = hit.contentType;
                break;
            }
        }
    }
    if (data === undefined)
        return undefined;
    return {
        data,
        contentType: contentType ?? 'application/octet-stream',
        // A custom artwork directory can change any slug at any time — even slugs
        // that also ship packaged, such as the captain avatar — so nothing may sit
        // in the browser cache while one is configured, nor for bytes that came
        // from it. Otherwise packaged bytes cached before a file was dropped in
        // would keep winning for 24h, which looks exactly like a broken override.
        cacheControl: fromCustom || options.customArtDir !== undefined ? 'no-store' : 'public, max-age=86400',
    };
}
export function apply(ctx, config) {
    /** True when a native team-mode service is present and the switch is on. */
    const teamEnabled = (agent) => {
        const mode = nativeTeamMode(ctx);
        if (mode === undefined)
            return true;
        try {
            return mode.isEnabled(agent);
        }
        catch {
            return false;
        }
    };
    const resolved = {
        stateDir: config.stateDir ?? '.agent-teams',
        memberProvider: config.memberProvider ?? 'spawn',
        memberModel: config.memberModel,
        memberLlmProvider: config.memberLlmProvider,
        executionPrompt: config.executionPrompt,
        fallback: config.fallback,
        memberMaxDepth: config.memberMaxDepth ?? 0,
        maxMembers: config.maxMembers ?? 8,
        profiles: config.profiles ?? {},
        isTeamEnabled: teamEnabled,
        // Owner configuration is validated once, at mount: an empty or malformed
        // policy must never reach a member creation path.
        toolPolicies: parseToolPolicies(config.toolPolicies),
    };
    // Custom mascot artwork is optional: every slug the directory does not
    // provide keeps the packaged whale image.
    const customArtDir = config.artworkDir === undefined ? undefined : resolve(config.artworkDir);
    if (customArtDir !== undefined)
        ctx.logger.info(`agent-teams: custom artwork directory ${customArtDir}`);
    // Provider registration is a sibling plugin's effect (`subagent-spawn` /
    // `subagent-fork` rows), which can land after this mount under the Loader's
    // concurrent activation — so capability validation happens at the first
    // member spawn (`spawnMember`), the earliest point the provider list is
    // settled, rather than here.
    const agentTeamsRuntime = registerAgentTeamsTools(ctx, resolved);
    installTeamCapabilities(ctx, {
        stateDir: resolved.stateDir,
        isPendingMember: agentTeamsRuntime.isPendingMember,
        order: config.promptSectionOrder,
        isTeamEnabled: teamEnabled,
        // Keep the bounded profile directory available without extra tool calls.
        // installTeamCapabilities snapshots this once; no business state rewrites it.
        captainPrompt: () => usageSectionText(TEAM_TOOL_NAMES.join(', '), formatProfilesForPrompt(config.profiles)),
    });
    // Deterministic activation surfaces: the closed-namespace `/agent-teams`
    // host command (surfaces in the Web GUI slash menu via the Harness
    // ui-commands client) and the plain-text gesture boundary for surfaces
    // without command adjudication (headless CLI). Both default on; a profile
    // can disable them to keep the natural-language trigger exclusive.
    //
    // `commands` is registered lazily (not a required inject): it ships in the
    // base bundle of every standard profile, but a minimal composition that
    // omits the command registry keeps the plugin fully functional — the fiber
    // never pends on it and simply never gains the slash command.
    if (config.slashCommand ?? true) {
        ctx.inject(['commands'], (commandCtx) => {
            registerAgentTeamsCommand(commandCtx, () => config.profiles ?? {});
        });
        installAgentTeamsGestureBoundary(ctx, () => config.profiles ?? {});
    }
    // The activity panel data/artwork routes need the Web server and the
    // workspace registry, which headless profiles do not mount; under
    // concurrent activation they may also bind after this plugin. Register the
    // routes lazily: try now, then on each service binding event. In a webless
    // profile the plugin stays tool-only and never blocks boot.
    let webRegistered = false;
    const registerWebSurface = () => {
        if (webRegistered)
            return;
        const rawWebServer = (ctx.get(WEB_SERVER_KEYS[0]) ?? ctx.get(WEB_SERVER_KEYS[1]));
        const workspaceRegistry = (ctx.get(WORKSPACE_KEYS[0]) ?? ctx.get(WORKSPACE_KEYS[1]));
        if (rawWebServer === undefined || workspaceRegistry === undefined)
            return;
        const webServer = authenticatedWebRoutes(rawWebServer, () => ctx.get('connection'));
        webRegistered = true;
        // Activity panel data route: the browser floater polls this for team
        // snapshots (disk truth + live subagent activity). Mirrors the Claude
        // Code desktop watcher's server-side snapshot pattern.
        ctx.effect(() => webServer.register({
            kind: 'exact',
            path: '/plugins/dsh-agent-teams/state',
            handler: async (req, res) => {
                const url = new URL(req.url ?? '/', 'http://x');
                const captainSessionId = url.searchParams.get('session')?.trim() || undefined;
                const roots = workspaceRegistry.list().map((workspace) => ({
                    workspace: workspace.title,
                    // The panel audits the same current bytes as agent_teams_status, so it
                    // cannot advertise a passing gate over a changed revision (#161).
                    workspacePath: workspace.path,
                    stateRoot: join(workspace.path, resolved.stateDir),
                }));
                // ?archived=1 serves teams moved to archive/ (post-delete review).
                const snapshots = url.searchParams.get('archived') === '1'
                    ? await collectArchivedTeamsActivity(ctx, roots, captainSessionId)
                    : await collectTeamsActivity(ctx, roots, captainSessionId, url.searchParams.get('summary') === '1');
                writeJsonWithEtag(req, res, JSON.stringify({ teams: snapshots }));
            },
        }), 'agent-teams: activity route');
        ctx.effect(() => webServer.register({
            kind: 'exact',
            path: '/plugins/dsh-agent-teams/halt',
            handler: async (req, res) => {
                if (req.method !== 'POST') {
                    res.writeHead(405, { allow: 'POST', 'cache-control': 'no-store' });
                    res.end();
                    return;
                }
                let payload;
                try {
                    payload = await readJsonRequest(req);
                }
                catch (error) {
                    res.writeHead(error instanceof RequestBodyError ? error.status : 400, { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store' });
                    res.end(JSON.stringify({ error: error instanceof Error ? error.message : 'invalid request body' }));
                    return;
                }
                const sessionId = typeof payload.sessionId === 'string' ? payload.sessionId.trim() : '';
                const teamId = typeof payload.teamId === 'string' ? payload.teamId.trim() : '';
                if (sessionId === '' || teamId === '') {
                    res.writeHead(400, { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store' });
                    res.end(JSON.stringify({ error: 'sessionId and teamId are required' }));
                    return;
                }
                const captain = ctx.agents.get(sessionId);
                if (captain === undefined) {
                    res.writeHead(409, { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store' });
                    res.end(JSON.stringify({ error: 'captain session is not attached' }));
                    return;
                }
                const workspace = captain.session.header.cwd ?? process.cwd();
                const stateRoot = join(workspace, resolved.stateDir);
                const team = await findTeamByCaptain(stateRoot, captain.id, await leadIdentityOfAsync(ctx, captain.session));
                if (team === undefined || team.id !== teamId) {
                    res.writeHead(404, { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store' });
                    res.end(JSON.stringify({ error: 'team not found for this captain' }));
                    return;
                }
                try {
                    const result = await haltTeamWork({
                        ctx,
                        stateRoot,
                        teamId,
                        captain,
                    });
                    res.writeHead(200, { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store' });
                    res.end(JSON.stringify(result));
                }
                catch (error) {
                    ctx.logger.warn(`agent-teams: halt failed for ${teamId}: ${String(error)}`);
                    res.writeHead(500, { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store' });
                    res.end(JSON.stringify({ error: 'failed to stop the team' }));
                }
            },
        }), 'agent-teams: halt route');
        // Read-only view of the official subagent allowed-model policy for this
        // captain session. The plan editor filters its model picker with this so a
        // member route can only be chosen from the same allowlist the host will
        // enforce at spawn time.
        ctx.effect(() => webServer.register({
            kind: 'exact',
            path: '/plugins/dsh-agent-teams/model-policy',
            handler: async (req, res) => {
                const url = new URL(req.url ?? '/', 'http://x');
                const sessionId = url.searchParams.get('session')?.trim() || undefined;
                if (sessionId === undefined) {
                    res.writeHead(400, { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store' });
                    res.end(JSON.stringify({ error: 'session is required' }));
                    return;
                }
                const captain = ctx.agents.get(sessionId);
                if (captain === undefined) {
                    res.writeHead(409, { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store' });
                    res.end(JSON.stringify({ error: 'captain session is not attached' }));
                    return;
                }
                try {
                    const allowedModels = memberModelSelectionPolicy(ctx, captain.session);
                    res.writeHead(200, { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store' });
                    res.end(JSON.stringify({ enabled: allowedModels !== undefined, allowedModels: allowedModels ?? null }));
                }
                catch (error) {
                    ctx.logger.warn(`agent-teams: model-policy read failed: ${String(error)}`);
                    res.writeHead(500, { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store' });
                    res.end(JSON.stringify({ error: 'failed to read model policy' }));
                }
            },
        }), 'agent-teams: model policy route');
        // 模型菜单「启用AgentTeam」开关。官方任务工具与官方团队 UI 行已在 bundle
        // 层停用；原生服务只负责保存每个 Session 的持久开关，这里让开关直接控制
        // Fish AgentTeams（关闭时工具与提示词都不参与本会话）。
        ctx.effect(() => webServer.register({
            kind: 'exact',
            path: '/plugins/dsh-agent-teams/mode',
            handler: async (req, res) => {
                const url = new URL(req.url ?? '/', 'http://x');
                const service = nativeTeamMode(ctx);
                const respond = (status, body) => {
                    res.writeHead(status, { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store' });
                    res.end(JSON.stringify(body));
                };
                if (service === undefined) {
                    respond(503, { error: 'native team-mode service is not mounted' });
                    return;
                }
                const lookup = (sessionId) => ctx.agents.get(sessionId);
                if (req.method === 'GET') {
                    const sessionId = url.searchParams.get('session')?.trim() ?? '';
                    if (sessionId === '') {
                        respond(400, { error: 'session is required' });
                        return;
                    }
                    const agent = lookup(sessionId);
                    if (agent === undefined) {
                        respond(409, { error: 'session is not attached' });
                        return;
                    }
                    respond(200, { enabled: service.isEnabled(agent) });
                    return;
                }
                if (req.method !== 'POST') {
                    res.writeHead(405, { allow: 'GET, POST', 'cache-control': 'no-store' });
                    res.end();
                    return;
                }
                let payload;
                try {
                    payload = await readJsonRequest(req);
                }
                catch (error) {
                    respond(error instanceof RequestBodyError ? error.status : 400, { error: error instanceof Error ? error.message : 'invalid request body' });
                    return;
                }
                const sessionId = typeof payload['sessionId'] === 'string' ? payload['sessionId'].trim() : '';
                const enabled = payload['enabled'];
                if (sessionId === '' || typeof enabled !== 'boolean') {
                    respond(400, { error: 'sessionId and enabled are required' });
                    return;
                }
                const agent = lookup(sessionId);
                if (agent === undefined) {
                    respond(409, { error: 'session is not attached' });
                    return;
                }
                try {
                    await service.setEnabled(agent, enabled);
                    respond(200, { ok: true, enabled });
                }
                catch (error) {
                    ctx.logger.warn(`agent-teams: mode switch failed: ${String(error)}`);
                    respond(409, { error: error instanceof Error ? error.message : 'failed to switch AgentTeam mode' });
                }
            },
        }), 'agent-teams: mode route');
        ctx.effect(() => webServer.register({
            kind: 'exact',
            path: '/plugins/dsh-agent-teams/plan',
            handler: async (req, res) => {
                if (req.method !== 'POST') {
                    res.writeHead(405, { allow: 'POST', 'cache-control': 'no-store' });
                    res.end();
                    return;
                }
                let payload;
                try {
                    payload = await readJsonRequest(req);
                }
                catch (error) {
                    res.writeHead(error instanceof RequestBodyError ? error.status : 400, { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store' });
                    res.end(JSON.stringify({ error: error instanceof Error ? error.message : 'invalid request body' }));
                    return;
                }
                const sessionId = typeof payload['sessionId'] === 'string' ? payload['sessionId'].trim() : '';
                const teamId = typeof payload['teamId'] === 'string' ? payload['teamId'].trim() : '';
                const action = typeof payload['action'] === 'string' ? payload['action'] : '';
                if (sessionId === '' || teamId === '' || action === '') {
                    res.writeHead(400, { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store' });
                    res.end(JSON.stringify({ error: 'sessionId, teamId, and action are required' }));
                    return;
                }
                const captain = ctx.agents.get(sessionId);
                if (captain === undefined) {
                    res.writeHead(409, { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store' });
                    res.end(JSON.stringify({ error: 'captain session is not attached' }));
                    return;
                }
                const workspace = captain.session.header.cwd ?? process.cwd();
                const stateRoot = join(workspace, resolved.stateDir);
                const team = await findTeamByCaptain(stateRoot, captain.id, await leadIdentityOfAsync(ctx, captain.session));
                if (team === undefined || team.id !== teamId) {
                    res.writeHead(404, { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store' });
                    res.end(JSON.stringify({ error: 'team not found for this captain' }));
                    return;
                }
                try {
                    if (action === 'approve') {
                        const approved = await agentTeamsRuntime.approveStagedTeam(captain, teamId);
                        // The browser receives the HTTP result, so the model needs its own
                        // control message. steer wakes an idle captain or joins its next
                        // step; the tool approve path already returns to the model itself.
                        try {
                            captain.steer(createUserMessage({
                                content: [{ type: 'text', text: stagedPlanApprovedContext(team.name) }],
                                source: agentTeamsSource({ kind: 'agent-teams' }, observedSessionFormatVersion(captain)),
                            }));
                        }
                        catch (error) {
                            // Approval is already committed. Do not report a failed approval
                            // and invite a retry that could duplicate the user's action.
                            ctx.logger.warn(`agent-teams: approval notification failed for ${teamId}: ${String(error)}`);
                        }
                        res.writeHead(200, { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store' });
                        res.end(JSON.stringify({ ok: true, phase: 'running', ...approved }));
                        return;
                    }
                    if (action === 'continue') {
                        const continued = await agentTeamsRuntime.continueStagedPlanning(captain, teamId);
                        res.writeHead(200, { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store' });
                        res.end(JSON.stringify({ ok: true, phase: 'staged', review: 'awaiting_feedback', ...continued }));
                        return;
                    }
                    if (action === 'discard') {
                        const discarded = await agentTeamsRuntime.discardStagedTeam(captain, teamId);
                        res.writeHead(200, { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store' });
                        res.end(JSON.stringify({ ok: true, phase: 'archived', ...discarded }));
                        return;
                    }
                    const dependencies = Array.isArray(payload['dependencies'])
                        ? payload['dependencies'].filter((item) => typeof item === 'string')
                        : [];
                    let mutation;
                    if (action === 'update_member') {
                        if (typeof payload['memberName'] !== 'string'
                            || typeof payload['provider'] !== 'string'
                            || typeof payload['model'] !== 'string')
                            throw new Error('memberName, provider, and model are required');
                        mutation = {
                            action,
                            memberName: payload['memberName'],
                            provider: payload['provider'],
                            model: payload['model'],
                            ...typeof payload['role'] === 'string' || payload['role'] === null ? { role: payload['role'] } : {},
                            ...typeof payload['reasoningEffort'] === 'string' || payload['reasoningEffort'] === null
                                ? { reasoningEffort: payload['reasoningEffort'] }
                                : {},
                            ...typeof payload['executionPrompt'] === 'string' || payload['executionPrompt'] === null
                                ? { executionPrompt: payload['executionPrompt'] }
                                : {},
                            ...typeof payload['tool_policy'] === 'string' ? { toolPolicy: payload['tool_policy'] } : {},
                        };
                    }
                    else if (action === 'update_task') {
                        if (typeof payload['taskId'] !== 'string' || typeof payload['subject'] !== 'string') {
                            throw new Error('taskId and subject are required');
                        }
                        mutation = {
                            action,
                            taskId: payload['taskId'],
                            subject: payload['subject'],
                            dependencies,
                            ...typeof payload['description'] === 'string' || payload['description'] === null
                                ? { description: payload['description'] }
                                : {},
                            ...typeof payload['assignee'] === 'string' || payload['assignee'] === null
                                ? { assignee: payload['assignee'] }
                                : {},
                        };
                    }
                    else if (action === 'add_task') {
                        if (typeof payload['subject'] !== 'string')
                            throw new Error('subject is required');
                        mutation = {
                            action,
                            subject: payload['subject'],
                            dependencies,
                            ...typeof payload['description'] === 'string' || payload['description'] === null
                                ? { description: payload['description'] }
                                : {},
                            ...typeof payload['assignee'] === 'string' || payload['assignee'] === null
                                ? { assignee: payload['assignee'] }
                                : {},
                        };
                    }
                    else if (action === 'remove_task') {
                        if (typeof payload['taskId'] !== 'string')
                            throw new Error('taskId is required');
                        mutation = { action, taskId: payload['taskId'] };
                    }
                    else {
                        throw new Error(`unknown plan action "${action}"`);
                    }
                    const updated = await agentTeamsRuntime.updateStagedPlan(captain, teamId, mutation);
                    res.writeHead(200, { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store' });
                    res.end(JSON.stringify({ ok: true, phase: updated.phase, members: updated.members.length, tasks: updated.tasks.length }));
                }
                catch (error) {
                    res.writeHead(409, { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store' });
                    res.end(JSON.stringify({ error: error instanceof Error ? error.message : 'plan operation failed' }));
                }
            },
        }), 'agent-teams: plan route');
        // Mascot artwork: serve the role/action images to the activity panel. The
        // bundled whale images ship with the bundle (files: assets/); an optional
        // `artworkDir` replaces them slug by slug, and the vendor namespace
        // (`member-<vendor>-<role>`, `team-lead-<vendor>`) lets one role look
        // different per model vendor. Only slugs this module knows reach the
        // filesystem, so no other name can be read.
        const writeJsonError = (res, status, message, extra) => {
            res.writeHead(status, { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store' });
            res.end(JSON.stringify({ error: message, ...extra }));
        };
        const writeControlError = (res, error, fallbackMessage) => {
            if (error instanceof RuntimeControlError) {
                writeJsonError(res, error.status, error.message, error.revision === undefined ? undefined : { revision: error.revision });
                return;
            }
            writeJsonError(res, 500, error instanceof Error ? error.message : fallbackMessage);
        };
        const resolveTeamTarget = async (sessionId, teamId) => {
            const liveCaptain = ctx.agents.get(sessionId);
            if (liveCaptain !== undefined) {
                const workspace = liveCaptain.session.header.cwd ?? process.cwd();
                const stateRoot = join(workspace, resolved.stateDir);
                const team = await findTeamByCaptain(stateRoot, liveCaptain.id, await leadIdentityOfAsync(ctx, liveCaptain.session));
                if (team !== undefined && team.id === teamId) {
                    return { workspace, stateRoot, captain: liveCaptain };
                }
            }
            // Cross-workspace / post-restart fallback for TeamConsole actions when the
            // captain session is currently cold. Match the exact teamId + captainSessionId.
            for (const ws of workspaceRegistry.list()) {
                const stateRoot = join(ws.path, resolved.stateDir);
                try {
                    const team = await readTeam(stateRoot, teamId);
                    if (team !== undefined && team.captainSessionId === sessionId) {
                        return { workspace: ws.path, stateRoot, captain: liveCaptain };
                    }
                }
                catch {
                    continue;
                }
            }
            return undefined;
        };
        const readPostControlTarget = async (req, res) => {
            if (req.method !== 'POST') {
                res.writeHead(405, { allow: 'POST', 'cache-control': 'no-store' });
                res.end();
                return undefined;
            }
            let payload;
            try {
                payload = await readJsonRequest(req);
            }
            catch (error) {
                writeJsonError(res, error instanceof RequestBodyError ? error.status : 400, error instanceof Error ? error.message : 'invalid request body');
                return undefined;
            }
            const sessionId = typeof payload['sessionId'] === 'string' ? payload['sessionId'].trim() : '';
            const teamId = typeof payload['teamId'] === 'string' ? payload['teamId'].trim() : '';
            if (sessionId === '' || teamId === '') {
                writeJsonError(res, 400, 'sessionId and teamId are required');
                return undefined;
            }
            const target = await resolveTeamTarget(sessionId, teamId);
            if (target === undefined) {
                writeJsonError(res, 404, 'team not found for this captain');
                return undefined;
            }
            return { payload, sessionId, teamId, target };
        };
        ctx.effect(() => webServer.register({
            kind: 'exact',
            path: '/plugins/dsh-agent-teams/models',
            handler: async (req, res) => {
                if (req.method !== 'GET') {
                    res.writeHead(405, { allow: 'GET', 'cache-control': 'no-store' });
                    res.end();
                    return;
                }
                try {
                    const catalog = await listHostModelCatalog(ctx);
                    res.writeHead(200, { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store' });
                    res.end(JSON.stringify(catalog));
                }
                catch (error) {
                    ctx.logger.warn(`agent-teams: model catalog route failed: ${String(error)}`);
                    writeJsonError(res, 500, 'failed to load model catalog');
                }
            },
        }), 'agent-teams: models route');
        ctx.effect(() => webServer.register({
            kind: 'exact',
            path: '/plugins/dsh-agent-teams/pause',
            handler: async (req, res) => {
                const parsed = await readPostControlTarget(req, res);
                if (parsed === undefined)
                    return;
                const expectedRevision = typeof parsed.payload['expectedRevision'] === 'number' && Number.isSafeInteger(parsed.payload['expectedRevision'])
                    ? parsed.payload['expectedRevision']
                    : undefined;
                try {
                    const result = await agentTeamsRuntime.pauseTeam({
                        workspace: parsed.target.workspace,
                        teamId: parsed.teamId,
                        captain: parsed.target.captain,
                        expectedRevision,
                    });
                    res.writeHead(200, { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store' });
                    res.end(JSON.stringify(result));
                }
                catch (error) {
                    ctx.logger.warn(`agent-teams: pause failed for ${parsed.teamId}: ${String(error)}`);
                    writeControlError(res, error, 'failed to pause team');
                }
            },
        }), 'agent-teams: pause route');
        ctx.effect(() => webServer.register({
            kind: 'exact',
            path: '/plugins/dsh-agent-teams/resume',
            handler: async (req, res) => {
                const parsed = await readPostControlTarget(req, res);
                if (parsed === undefined)
                    return;
                const expectedRevision = typeof parsed.payload['expectedRevision'] === 'number' && Number.isSafeInteger(parsed.payload['expectedRevision'])
                    ? parsed.payload['expectedRevision']
                    : undefined;
                const requestId = typeof parsed.payload['requestId'] === 'string' && parsed.payload['requestId'].trim() !== ''
                    ? parsed.payload['requestId'].trim()
                    : undefined;
                const reason = typeof parsed.payload['reason'] === 'string' && parsed.payload['reason'].trim() !== ''
                    ? parsed.payload['reason'].trim()
                    : undefined;
                try {
                    const result = await agentTeamsRuntime.resumeTeam({
                        workspace: parsed.target.workspace,
                        teamId: parsed.teamId,
                        captain: parsed.target.captain,
                        expectedRevision,
                        requestId,
                        reason,
                    });
                    res.writeHead(200, { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store' });
                    res.end(JSON.stringify(result));
                }
                catch (error) {
                    ctx.logger.warn(`agent-teams: resume failed for ${parsed.teamId}: ${String(error)}`);
                    writeControlError(res, error, 'failed to resume team');
                }
            },
        }), 'agent-teams: resume route');
        ctx.effect(() => webServer.register({
            kind: 'exact',
            path: '/plugins/dsh-agent-teams/member-model',
            handler: async (req, res) => {
                const parsed = await readPostControlTarget(req, res);
                if (parsed === undefined)
                    return;
                const expectedRevision = typeof parsed.payload['expectedRevision'] === 'number' && Number.isSafeInteger(parsed.payload['expectedRevision'])
                    ? parsed.payload['expectedRevision']
                    : undefined;
                const parseRoute = (raw) => {
                    if (typeof raw !== 'object' || raw === null || Array.isArray(raw))
                        return undefined;
                    const rec = raw;
                    if (typeof rec['provider'] !== 'string' || typeof rec['model'] !== 'string')
                        return undefined;
                    const effort = typeof rec['reasoningEffort'] === 'string' || rec['reasoningEffort'] === null
                        ? rec['reasoningEffort']
                        : undefined;
                    return { provider: rec['provider'], model: rec['model'], ...effort === undefined ? {} : { reasoningEffort: effort } };
                };
                const captainModel = parseRoute(parsed.payload['captainModel']);
                const members = [];
                if (Array.isArray(parsed.payload['members'])) {
                    for (const item of parsed.payload['members']) {
                        if (typeof item !== 'object' || item === null || Array.isArray(item)) {
                            writeJsonError(res, 400, 'each entry in members must be an object');
                            return;
                        }
                        const rec = item;
                        const route = parseRoute(rec);
                        if (typeof rec['memberName'] !== 'string' || route === undefined) {
                            writeJsonError(res, 400, 'each member entry requires memberName, provider, and model');
                            return;
                        }
                        members.push({ memberName: rec['memberName'], ...route });
                    }
                }
                else if (typeof parsed.payload['memberName'] === 'string') {
                    const single = parseRoute(parsed.payload);
                    if (single === undefined) {
                        writeJsonError(res, 400, 'provider and model are required');
                        return;
                    }
                    members.push({ memberName: parsed.payload['memberName'], ...single });
                }
                try {
                    const result = await agentTeamsRuntime.switchModels({
                        workspace: parsed.target.workspace,
                        teamId: parsed.teamId,
                        captain: parsed.target.captain,
                        expectedRevision,
                        captainModel,
                        members,
                    });
                    res.writeHead(200, { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store' });
                    res.end(JSON.stringify(result));
                }
                catch (error) {
                    ctx.logger.warn(`agent-teams: model switch failed for ${parsed.teamId}: ${String(error)}`);
                    writeControlError(res, error, 'failed to switch team models');
                }
            },
        }), 'agent-teams: member-model route');
        ctx.effect(() => webServer.register({
            kind: 'exact',
            path: '/plugins/dsh-agent-teams/message',
            handler: async (req, res) => {
                const parsed = await readPostControlTarget(req, res);
                if (parsed === undefined)
                    return;
                const to = typeof parsed.payload['to'] === 'string' ? parsed.payload['to'].trim() : '';
                const content = typeof parsed.payload['content'] === 'string' ? parsed.payload['content'].trim() : '';
                if (to === '' || content === '') {
                    writeJsonError(res, 400, 'to and content are required');
                    return;
                }
                try {
                    const result = await agentTeamsRuntime.sendDirectMessage({
                        workspace: parsed.target.workspace,
                        teamId: parsed.teamId,
                        captain: parsed.target.captain,
                        to,
                        content,
                    });
                    res.writeHead(200, { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store' });
                    res.end(JSON.stringify(result));
                }
                catch (error) {
                    ctx.logger.warn(`agent-teams: direct message failed for ${parsed.teamId}: ${String(error)}`);
                    writeControlError(res, error, 'failed to send direct message');
                }
            },
        }), 'agent-teams: message route');
        ctx.effect(() => webServer.register({
            kind: 'exact',
            path: '/plugins/dsh-agent-teams/reassign',
            handler: async (req, res) => {
                const parsed = await readPostControlTarget(req, res);
                if (parsed === undefined)
                    return;
                const taskId = typeof parsed.payload['taskId'] === 'string' ? parsed.payload['taskId'].trim() : '';
                const assignee = typeof parsed.payload['assignee'] === 'string' ? parsed.payload['assignee'].trim() : '';
                const reason = typeof parsed.payload['reason'] === 'string' ? parsed.payload['reason'].trim() : undefined;
                if (taskId === '' || assignee === '') {
                    writeJsonError(res, 400, 'taskId and assignee are required');
                    return;
                }
                try {
                    const result = await agentTeamsRuntime.reassignTask({
                        workspace: parsed.target.workspace,
                        teamId: parsed.teamId,
                        captain: parsed.target.captain,
                        taskId,
                        assignee,
                        reason,
                    });
                    res.writeHead(200, { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store' });
                    res.end(JSON.stringify(result));
                }
                catch (error) {
                    ctx.logger.warn(`agent-teams: task reassign failed for ${parsed.teamId}/${taskId}: ${String(error)}`);
                    writeControlError(res, error, 'failed to reassign task');
                }
            },
        }), 'agent-teams: reassign route');
        ctx.effect(() => webServer.register({
            kind: 'exact',
            path: '/plugins/dsh-agent-teams/archive',
            handler: async (req, res) => {
                const parsed = await readPostControlTarget(req, res);
                if (parsed === undefined)
                    return;
                try {
                    const result = await agentTeamsRuntime.archiveTeam({
                        workspace: parsed.target.workspace,
                        teamId: parsed.teamId,
                        captain: parsed.target.captain,
                    });
                    res.writeHead(200, { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store' });
                    res.end(JSON.stringify(result));
                }
                catch (error) {
                    ctx.logger.warn(`agent-teams: archive failed for ${parsed.teamId}: ${String(error)}`);
                    writeControlError(res, error, 'failed to archive team');
                }
            },
        }), 'agent-teams: archive route');
        ctx.effect(() => webServer.register({
            kind: 'exact',
            path: '/plugins/dsh-agent-teams/compact',
            handler: async (req, res) => {
                const parsed = await readPostControlTarget(req, res);
                if (parsed === undefined)
                    return;
                const memberName = typeof parsed.payload['memberName'] === 'string' ? parsed.payload['memberName'].trim() : '';
                if (memberName === '') {
                    writeJsonError(res, 400, 'memberName is required');
                    return;
                }
                try {
                    const result = await agentTeamsRuntime.compactMember({
                        workspace: parsed.target.workspace,
                        teamId: parsed.teamId,
                        memberName,
                    });
                    res.writeHead(200, { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store' });
                    res.end(JSON.stringify(result));
                }
                catch (error) {
                    ctx.logger.warn(`agent-teams: compact failed for ${parsed.teamId}/${memberName}: ${String(error)}`);
                    writeControlError(res, error, 'failed to compact member session');
                }
            },
        }), 'agent-teams: compact route');
        // Mascot artwork: serve the role/action images to the activity panel. An
        // explicit allowlist guards the route (no path traversal); the bundled whale
        // images ship with the bundle (files: assets/), and an optional `artworkDir`
        // replaces them slug by slug using the vendor namespace.
        const artDir = fileURLToPath(new URL('../assets/agent-teams/', import.meta.url));
        ctx.effect(() => webServer.register({
            kind: 'prefix',
            path: '/plugins/dsh-agent-teams/assets',
            handler: async (req, res) => {
                let name;
                try {
                    name = decodeURIComponent(new URL(req.url ?? '/', 'http://x').pathname.split('/').pop() ?? '');
                }
                catch {
                    // Malformed percent-encoding: treat as an unknown asset, not a 400.
                    res.writeHead(404);
                    res.end();
                    return;
                }
                // Most specific slug first: vendor+role, then role, then vendor, then the
                // packaged whale. A missing combination degrades instead of breaking.
                if (artworkCandidates(name).length === 0) {
                    res.writeHead(404);
                    res.end();
                    return;
                }
                try {
                    const resolved = await resolveArtwork(name, { artDir, customArtDir });
                    if (resolved === undefined)
                        throw new Error(`no artwork shipped for ${name}`);
                    res.writeHead(200, { 'content-type': resolved.contentType, 'cache-control': resolved.cacheControl });
                    res.end(resolved.data);
                }
                catch (error) {
                    ctx.logger.warn(`agent-teams: artwork read failed for ${name}: ${String(error)}`);
                    res.writeHead(404);
                    res.end();
                }
            },
        }), 'agent-teams: artwork route');
    };
    registerWebSurface();
    ctx.on('internal/service', (name) => {
        if (WEB_SERVER_KEYS.includes(name)
            || WORKSPACE_KEYS.includes(name)) {
            registerWebSurface();
        }
    });
}
