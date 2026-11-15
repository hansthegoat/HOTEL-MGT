const KEY = "hms_auth";
import type { Role } from "./operations";
export const SPLASH_EVENT = "hms:splash";

export function isAuthed() {
  return typeof window !== "undefined" && window.localStorage.getItem(KEY) === "true";
}
let mockPassword: string | undefined;
export function verifyMockPassword(password: string) { return Boolean(mockPassword && password === mockPassword); }
export function signIn(password?: string) {
  mockPassword = password;
  window.localStorage.setItem(KEY, "true");
  window.dispatchEvent(new Event(SPLASH_EVENT));
}
export function signOut() {
  mockPassword = undefined;
  window.localStorage.removeItem(KEY);
}

export const currentUser = {
  name: "Kofi Adu",
  firstName: "Kofi",
  role: "Manager",
  email: "kofi.adu@serenecourt.com.gh",
};
// Mock UI personas only. Server-side authorization is the source of truth in Phase 7.
export function getStaff(): { name: string; firstName: string; role: Role; email: string } {
  const role = typeof window !== "undefined" ? window.localStorage.getItem("hms_mock_role") : null;
  if (role === "Housekeeping")
    return { name: "Abena Frimpong", firstName: "Abena", role, email: "abena@serenecourt.com.gh" };
  if (role === "Maintenance")
    return { name: "Kofi Mensah", firstName: "Kofi", role, email: "kofi.mensah@serenecourt.com.gh" };
  if (role === "Owner") return { name: "Ama Owusu", firstName: "Ama", role, email: "ama.owusu@serenecourt.com.gh" };
  if (role === "Reception") return { name: "Adjoa Asante", firstName: "Adjoa", role, email: "adjoa.asante@serenecourt.com.gh" };
  if (role === "Finance/Admin") return { name: "Esi Darko", firstName: "Esi", role, email: "esi.darko@serenecourt.com.gh" };
  return { ...currentUser, role: role === "Owner" || role === 'Reception' || role === 'Finance/Admin' ? role : "Manager" };
}
