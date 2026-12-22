import test from "node:test";
import assert from "node:assert/strict";
import {
  canManageStaff, canViewStaffRecord, canViewPersonalDetails, canManageCertificate,
  publicStaffFields
} from "../src/staff-access.js";

const staff = { id: "s1", departmentId: "d1", fullName: "Example", personalPhone: "private" };

test("admin can manage staff and view personal details", () => {
  const admin = { staffPortalRole: "admin" };
  assert.equal(canManageStaff(admin), true);
  assert.equal(canViewStaffRecord(admin, staff), true);
  assert.equal(canViewPersonalDetails(admin, staff), true);
  assert.equal(canManageCertificate(admin, staff), true);
});

test("manager is restricted to assigned departments and cannot view personal details", () => {
  const manager = { staffPortalRole: "manager", departmentIds: ["d1"] };
  assert.equal(canViewStaffRecord(manager, staff), true);
  assert.equal(canViewStaffRecord(manager, { ...staff, departmentId: "d2" }), false);
  assert.equal(canViewPersonalDetails(manager, staff), false);
  assert.equal(canManageStaff(manager), false);
});

test("staff can access only their own record and cannot access another person's private details", () => {
  const user = { staffPortalRole: "staff", staffId: "s1" };
  assert.equal(canViewStaffRecord(user, staff), true);
  assert.equal(canViewStaffRecord(user, { ...staff, id: "s2" }), false);
  assert.equal(canViewPersonalDetails(user, staff), true);
  assert.equal(canViewPersonalDetails(user, { ...staff, id: "s2" }), false);
});

test("public staff projection excludes personal fields", () => {
  const projected = publicStaffFields(staff);
  assert.equal(projected.personalPhone, undefined);
  assert.equal(projected.fullName, "Example");
});
