// Server-side authorization helpers for Staff Portal routes.
const ADMIN_ROLES = new Set(["admin", "super_admin"]);
const STAFF_ROLES = new Set(["admin", "super_admin", "manager", "staff"]);

export function isStaffPortalUser(user) {
  return Boolean(user && STAFF_ROLES.has(user.staffPortalRole));
}

export function canManageStaff(user) {
  return Boolean(user && ADMIN_ROLES.has(user.staffPortalRole));
}

export function canViewStaffRecord(user, staff) {
  if (!user || !staff || !STAFF_ROLES.has(user.staffPortalRole)) return false;
  if (ADMIN_ROLES.has(user.staffPortalRole)) return true;
  if (user.staffPortalRole === "staff") return user.staffId === staff.id;
  return Array.isArray(user.departmentIds) && user.departmentIds.includes(staff.departmentId);
}

export function canViewPersonalDetails(user, staff) {
  if (!user || !staff) return false;
  return ADMIN_ROLES.has(user.staffPortalRole) ||
    (user.staffPortalRole === "staff" && user.staffId === staff.id);
}

export function canManageCertificate(user, staff) {
  return Boolean(user && staff && (
    ADMIN_ROLES.has(user.staffPortalRole) ||
    (user.staffPortalRole === "staff" && user.staffId === staff.id)
  ));
}

export function publicStaffFields(staff) {
  const { personalPhone, personalAddress, dateOfBirth, emergencyContact, ...visible } = staff;
  return visible;
}
