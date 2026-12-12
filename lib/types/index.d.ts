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
import type { Context } from '@deepseek-ai/cordis';
import z from '@deepseek-ai/schemastery';
import type { Agent } from '@deepseek-ai/dsh-agent';
import { type TeamProfileConfig } from './profiles.ts';
import { type MemberToolPolicy } from './tool-policies.ts';
/**
 * Native 0.2.1-rc.3+ team-mode service (row id `agent-team`). It owns the
 * durable per-Session `agentTeam` projection the model menu reads. Fish does
 * not use its task tools or UI (those rows are disabled; Fish owns both), only
 * the saved on/off switch, so the model-menu toggle can drive Fish AgentTeams.
 */
interface NativeTeamModeService {
    isEnabled(agent: Agent): boolean;
    setEnabled(agent: Agent, enabled: boolean, signal?: AbortSignal): Promise<void>;
}
/** Resolve the optional native team-mode service without requiring injection. */
export declare function nativeTeamMode(ctx: Context): NativeTeamModeService | undefined;
export declare const name = "agent-teams";
export declare const inject: string[];
/** Plugin configuration. */
export interface Config {
    /**
     * State directory name under the captain's workspace; team state lives at
     * `<workspace>/<stateDir>/<teamId>/` (default `.agent-teams`).
     */
    stateDir?: string;
    /** `ctx.subagents` provider used to spawn members; must support continuable children and personas (default `spawn`). */
    memberProvider?: string;
    /**
     * Optional model override applied to every member. The id is used verbatim.
     * When the captain's provider does not advertise it, the provider that does
     * is resolved from the live catalogs (only if exactly one advertises it);
     * set `memberLlmProvider` to name the owner explicitly instead.
     */
    memberModel?: string;
    /**
     * LLM provider route that owns `memberModel`. Set this when the member model
     * is served by a different provider than the captain's session; without it
     * the captain's provider is only used if it actually advertises the model,
     * and an ambiguous or unowned model fails with the provider catalogs instead
     * of being silently paired with the captain's route (issue #189).
     * Distinct from `memberProvider`, which is the subagent runtime backend.
     */
    memberLlmProvider?: string;
    /** Prompt injected into member personas and automatic task assignments. */
    executionPrompt?: string;
    /** Plugin-wide fallback route for unavailable member models. */
    fallback?: import('./profiles.ts').TeamModelFallbackConfig;
    /**
     * Member delegation depth cap, relative to the member (default `0`; `0`
     * forbids delegation entirely; `1` permits a member's direct children). The
     * Host's absolute subagent depth budget still applies on top of it and is
     * not raised by this option: a member already occupies Host delegation depth
     * 1, so one further level needs the Host setting `subagent.maxDepth` to be at
     * least 2 as well.
     */
    memberMaxDepth?: number;
    /** Team size cap in members (default `8`). */
    maxMembers?: number;
    /** Named multi-role team profiles. */
    profiles?: Record<string, TeamProfileConfig>;
    /**
     * Reusable per-member tool policies declared by the deployment owner (#59),
     * keyed by policy id. A member selects one by id (`tool_policy` on
     * `agent_teams_add_member`, a plan member, or a profile member row); the
     * Captain model can select an existing policy but never submit raw lists.
     * `allow` keeps only the named global tools (the four coordination tools are
     * always added); `deny` removes the named global tools. Captain-only tools
     * stay denied either way.
     */
    toolPolicies?: Record<string, MemberToolPolicy>;
    /** Prompt-section order for the usage policy (default `117`, after delegation policy). */
    promptSectionOrder?: number;
    /**
     * Register the deterministic `/agent-teams` activation surfaces (the
     * closed-namespace slash command and the plain-text gesture boundary).
     * Disable to keep the natural-language trigger as the only entry point.
     */
    slashCommand?: boolean;
    /**
     * Directory of custom mascot artwork that replaces the packaged whale
     * images slug by slug (`team-lead-v2.png`, `member-<role>-v2.png`,
     * `action-<state>-v2.png`). The `-v2` suffix is optional, and `.png`,
     * `.webp`, `.jpg`, `.jpeg`, `.gif` and `.svg` are accepted. Relative paths
     * resolve against the host process working directory; a slug without a
     * matching file keeps the packaged artwork.
     */
    artworkDir?: string;
}
export declare const Config: z<Config>;
/** The model-facing usage policy: when and how to drive AgentTeams. */
export declare function usageSectionText(toolNames: string, profilesText?: string): string;
/** One resolved artwork response: the bytes, their media type, and the cache policy. */
export interface ResolvedArtwork {
    data: Buffer;
    contentType: string;
    cacheControl: string;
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
export declare function resolveArtwork(name: string, options: {
    artDir: string;
    customArtDir?: string;
}): Promise<ResolvedArtwork | undefined>;
export declare function apply(ctx: Context, config: Config): void;
export {};
