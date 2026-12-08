// Focused unit tests for role assignment. No database needed: the repositories are stubs.
// Run after `npm run build` in apps/api:  node tests/security-role-assignment.spec.mjs
import assert from 'node:assert/strict';

const { UsersService } = await import('../apps/api/dist/modules/users/users.service.js');
const { ALL_PERMISSIONS } = await import('../apps/api/dist/common/constants/permissions.js');

let pass = 0, fail = 0;
const check = async (name, fn) => {
  try { await fn(); pass++; console.log('  PASS', name); }
  catch (e) { fail++; console.log('  FAIL', name, '-', e.message); }
};

const COMPANY = 'company-1';
const MANAGER_ROLE = { id: 'role-manager', companyId: COMPANY, name: 'مدير الشركة', permissions: [...ALL_PERMISSIONS], isSystem: true };
const NARROW_ROLE = { id: 'role-hr', companyId: COMPANY, name: 'موارد بشرية', permissions: ['users.read', 'users.write'] };
const FOREIGN_ROLE = { id: 'role-other', companyId: 'company-2', name: 'مدير شركة أخرى', permissions: [...ALL_PERMISSIONS] };

function build(role) {
  const users = {
    findOneBy: async () => ({ id: 'user-target', companyId: COMPANY, roleId: NARROW_ROLE.id, isSuperAdmin: false, isActive: true }),
    create: (v) => v,
    save: async (v) => v,
  };
  const roles = { findOneBy: async () => role, find: async () => [] };
  return new UsersService(users, roles);
}

const statusOf = (e) => e?.getStatus?.() ?? e?.status ?? 0;

// A narrow role holder (users.write only) must not be able to award the company-manager role.
await check('update: narrow role cannot assign a wider role', async () => {
  const svc = build(MANAGER_ROLE);
  const actor = { companyId: COMPANY, isSuperAdmin: false, permissions: [...NARROW_ROLE.permissions] };
  await assert.rejects(() => svc.update(actor, 'user-target', { roleId: MANAGER_ROLE.id }), (e) => statusOf(e) === 403);
});

await check('create: narrow role cannot create a user with a wider role', async () => {
  const svc = build(MANAGER_ROLE);
  const actor = { companyId: COMPANY, isSuperAdmin: false, permissions: [...NARROW_ROLE.permissions] };
  await assert.rejects(
    () => svc.create(actor, { email: 'x@erp.local', fullName: 'X', password: 'Passw0rd!', roleId: MANAGER_ROLE.id }),
    (e) => statusOf(e) === 403,
  );
});

// The same assignment is fine for someone who already holds every permission.
await check('update: manager can assign the manager role', async () => {
  const svc = build(MANAGER_ROLE);
  const actor = { companyId: COMPANY, isSuperAdmin: true, permissions: [...ALL_PERMISSIONS] };
  const out = await svc.update(actor, 'user-target', { roleId: MANAGER_ROLE.id });
  assert.equal(out.roleId, MANAGER_ROLE.id);
});

await check('update: equal-or-narrower role still assignable', async () => {
  const svc = build(NARROW_ROLE);
  const actor = { companyId: COMPANY, isSuperAdmin: false, permissions: [...NARROW_ROLE.permissions] };
  const out = await svc.update(actor, 'user-target', { roleId: NARROW_ROLE.id });
  assert.equal(out.roleId, NARROW_ROLE.id);
});

// A role from another company is still rejected before any permission comparison.
await check('update: role from another company rejected (400)', async () => {
  const svc = build(FOREIGN_ROLE);
  const actor = { companyId: COMPANY, isSuperAdmin: false, permissions: [...NARROW_ROLE.permissions] };
  await assert.rejects(() => svc.update(actor, 'user-target', { roleId: FOREIGN_ROLE.id }), (e) => statusOf(e) === 400);
});

console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail === 0 ? 0 : 1);
