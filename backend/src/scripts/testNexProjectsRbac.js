import assert from 'node:assert/strict';
import {
  resolveEffectiveProjectRole,
  canViewProject,
  canEditProject,
  canDuplicateProject,
  canArchiveOrDeleteProject,
  canManageProjectMembers,
  canCreateProjectInWorkspace
} from '../middleware/projectAccess.js';

const ownerUser = { id: 'u-owner', role: 'user' };
const adminUser = { id: 'u-admin', role: 'user' };
const devUser = { id: 'u-dev', role: 'user' };
const contribUser = { id: 'u-contrib', role: 'user' };
const viewerUser = { id: 'u-viewer', role: 'user' };
const outsiderUser = { id: 'u-outsider', role: 'user' };

const privateProject = {
  id: 'p-1',
  owner_id: ownerUser.id,
  visibility: 'private',
  deleted_at: null
};
const workspaceProject = { ...privateProject, id: 'p-2', visibility: 'workspace' };
const publicProject = { ...privateProject, id: 'p-3', visibility: 'public' };
const deletedProject = { ...privateProject, id: 'p-4', deleted_at: new Date().toISOString() };

// 1. Role resolution
assert.equal(resolveEffectiveProjectRole({ user: ownerUser, project: privateProject }), 'owner');
assert.equal(resolveEffectiveProjectRole({ user: adminUser, project: privateProject, projectMembership: { role: 'admin' } }), 'admin');
assert.equal(resolveEffectiveProjectRole({ user: devUser, project: privateProject, projectMembership: { role: 'developer' } }), 'developer');
assert.equal(resolveEffectiveProjectRole({ user: contribUser, project: privateProject, projectMembership: { role: 'contributor' } }), 'contributor');
assert.equal(resolveEffectiveProjectRole({ user: viewerUser, project: privateProject, projectMembership: { role: 'viewer' } }), 'viewer');
assert.equal(resolveEffectiveProjectRole({ user: outsiderUser, project: privateProject }), null);

// 2. Visibility rules
assert.equal(canViewProject({ user: outsiderUser, project: privateProject }), false);
assert.equal(canViewProject({ user: outsiderUser, project: workspaceProject, workspaceMembership: { role: 'member' } }), true);
assert.equal(resolveEffectiveProjectRole({ user: outsiderUser, project: workspaceProject, workspaceMembership: { role: 'member' } }), 'viewer');
assert.equal(resolveEffectiveProjectRole({ user: outsiderUser, project: workspaceProject, workspaceMembership: { role: 'admin' } }), 'admin');
assert.equal(canViewProject({ user: outsiderUser, project: publicProject }), true);
assert.equal(canViewProject({ user: ownerUser, project: deletedProject }), false);

// 3. Edit / Duplicate / Archive / Delete
assert.equal(canEditProject('owner'), true);
assert.equal(canEditProject('admin'), true);
assert.equal(canEditProject('developer'), false);
assert.equal(canEditProject('contributor'), false);
assert.equal(canEditProject('viewer'), false);

assert.equal(canDuplicateProject('developer'), true);
assert.equal(canDuplicateProject('contributor'), false);
assert.equal(canDuplicateProject('viewer'), false);

assert.equal(canArchiveOrDeleteProject('owner'), true);
assert.equal(canArchiveOrDeleteProject('admin'), false);
assert.equal(canArchiveOrDeleteProject('developer'), false);

// 4. Member management & owner protection
assert.equal(canManageProjectMembers('owner', 'owner', 'admin'), true);
assert.equal(canManageProjectMembers('owner', null, 'owner'), true);
assert.equal(canManageProjectMembers('admin', 'developer', 'contributor'), true);
assert.equal(canManageProjectMembers('admin', 'owner', 'viewer'), false);
assert.equal(canManageProjectMembers('admin', null, 'owner'), false);
assert.equal(canManageProjectMembers('developer', 'viewer', 'contributor'), false);
assert.equal(canManageProjectMembers('viewer', null, 'viewer'), false);

// 5. Workspace project creation
assert.equal(canCreateProjectInWorkspace({ role: 'owner' }), true);
assert.equal(canCreateProjectInWorkspace({ role: 'admin' }), true);
assert.equal(canCreateProjectInWorkspace({ role: 'member' }), true);
assert.equal(canCreateProjectInWorkspace({ role: 'viewer' }), false);
assert.equal(canCreateProjectInWorkspace(null), false);

console.log('NexProjects RBAC tests PASSED (all assertions verified).');
