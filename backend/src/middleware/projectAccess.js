// NexProjects server-side RBAC helpers (pure functions for easy unit testing)

export const PROJECT_ROLES = ['viewer', 'contributor', 'developer', 'admin', 'owner'];

export const ROLE_RANK = {
  viewer: 1,
  contributor: 2,
  developer: 3,
  admin: 4,
  owner: 5
};

export const WORKSPACE_ROLE_RANK = {
  viewer: 1,
  member: 2,
  admin: 3,
  owner: 4
};

export function hasProjectRole(role, minRole) {
  if (!role || !minRole) return false;
  return (ROLE_RANK[role] || 0) >= (ROLE_RANK[minRole] || 99);
}

export function resolveEffectiveProjectRole({
  user,
  project,
  projectMembership,
  workspaceMembership
}) {
  if (!user || !project || project.deleted_at) return null;
  if (project.owner_id === user.id) return 'owner';
  if (projectMembership?.role && ROLE_RANK[projectMembership.role]) {
    return projectMembership.role;
  }
  if (project.visibility === 'workspace' && workspaceMembership?.role) {
    if (workspaceMembership.role === 'owner' || workspaceMembership.role === 'admin') {
      return 'admin';
    }
    return 'viewer';
  }
  if (project.visibility === 'public') {
    return 'viewer';
  }
  return null;
}

export function canViewProject(ctx) {
  return Boolean(resolveEffectiveProjectRole(ctx));
}

export function canEditProject(role) {
  return hasProjectRole(role, 'admin');
}

export function canDuplicateProject(role) {
  return hasProjectRole(role, 'developer');
}

export function canArchiveOrDeleteProject(role) {
  return role === 'owner';
}

export function canManageProjectMembers(actorRole, targetCurrentRole = null, targetNewRole = null) {
  if (!hasProjectRole(actorRole, 'admin')) return false;
  // Only an owner can assign, modify, or remove another owner
  if (actorRole !== 'owner') {
    if (targetCurrentRole === 'owner') return false;
    if (targetNewRole === 'owner') return false;
  }
  return true;
}

export function canCreateProjectInWorkspace(workspaceMembership) {
  if (!workspaceMembership?.role) return false;
  return (WORKSPACE_ROLE_RANK[workspaceMembership.role] || 0) >= WORKSPACE_ROLE_RANK.member;
}
