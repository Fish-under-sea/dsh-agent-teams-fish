/**
 * Regression suite for DSH 0.4 workspace environment directory discovery
 * alongside legacy pre-0.4 `workspace.path` hosts.
 */
import assert from 'node:assert/strict'
import { join, resolve } from 'node:path'
import test from 'node:test'
import { workspaceStateRoots } from '../lib/workspace-roots.js'

test('reads directories from DSH 0.4 default environment resources', () => {
  const registry = {
    environments: {
      get(id) {
        if (id === 'env-1') {
          return {
            resources: [
              { kind: 'file', path: '/ignored/file.txt' },
              { kind: 'dir', path: '/work/alpha' },
              { kind: 'dir', path: '/work/beta' },
            ],
          }
        }
        return undefined
      },
    },
    list() {
      return [{ id: 'w1', title: 'Multi-dir Workspace', defaultEnvironmentId: 'env-1' }]
    },
  }
  const roots = workspaceStateRoots(registry, '.agent-teams')
  assert.deepEqual(roots, [
    { workspace: 'Multi-dir Workspace', workspacePath: '/work/alpha', stateRoot: join('/work/alpha', '.agent-teams') },
    { workspace: 'Multi-dir Workspace', workspacePath: '/work/beta', stateRoot: join('/work/beta', '.agent-teams') },
  ])
})

test('falls back to environments.mainDirectory, environments.require, and session cwds with deduplication', () => {
  const registry = {
    environments: {
      get() { return undefined },
      mainDirectory(id) { return id === 'env-main' ? '/work/main' : undefined },
      require(id) {
        if (id === 'env-req') return { resources: [{ kind: 'dir', path: '/work/req' }] }
        throw new Error('missing environment')
      },
    },
    list() {
      return [
        {
          id: 'w1',
          title: 'MainDir',
          defaultEnvironmentId: 'env-main',
          getSessionHeaders: () => [
            { cwd: '/work/main' },
            { cwd: '/work/session-extra' },
          ],
        },
        {
          id: 'w2',
          title: 'RequireDir',
          defaultEnvironmentId: 'env-req',
          getSessionHeaders: () => [{ cwd: '/work/main' }],
        },
      ]
    },
  }
  const roots = workspaceStateRoots(registry, '.agent-teams')
  assert.deepEqual(
    roots.map(r => ({ workspace: r.workspace, key: resolve(r.stateRoot) })),
    [
      { workspace: 'MainDir', key: resolve(join('/work/main', '.agent-teams')) },
      { workspace: 'MainDir', key: resolve(join('/work/session-extra', '.agent-teams')) },
      { workspace: 'RequireDir', key: resolve(join('/work/req', '.agent-teams')) },
    ],
  )
})

test('skips an unresolvable workspace without failing healthy workspaces', () => {
  const registry = {
    environments: {
      get(id) {
        if (id === 'broken') throw new Error('environment corrupt')
        if (id === 'healthy') return { resources: [{ kind: 'dir', path: '/work/ok' }] }
        return undefined
      },
    },
    list() {
      return [
        { id: 'w-bad', title: 'Broken', defaultEnvironmentId: 'broken' },
        { id: 'w-ok', title: 'Healthy', defaultEnvironmentId: 'healthy' },
      ]
    },
  }
  const roots = workspaceStateRoots(registry, '.agent-teams')
  assert.deepEqual(roots, [
    { workspace: 'Healthy', workspacePath: '/work/ok', stateRoot: join('/work/ok', '.agent-teams') },
  ])
})

test('retains legacy pre-0.4 workspace.path support', () => {
  const registry = {
    list() {
      return [{ id: 'w-legacy', title: 'Legacy', path: '/work/legacy' }]
    },
  }
  const roots = workspaceStateRoots(registry, '.agent-teams')
  assert.deepEqual(roots, [
    { workspace: 'Legacy', workspacePath: '/work/legacy', stateRoot: join('/work/legacy', '.agent-teams') },
  ])
})
