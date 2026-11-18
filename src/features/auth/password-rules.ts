/** The password rules, written once for every screen that sets a password. */
export const PASSWORD_MIN = 10;

export interface PasswordRule {
  id: "length" | "number" | "letter";
  label: string;
  ok: boolean;
}

export function passwordRules(password: string): PasswordRule[] {
  return [
    { id: "length", label: `At least ${PASSWORD_MIN} characters`, ok: password.length >= PASSWORD_MIN },
    { id: "number", label: "At least one number", ok: /\d/.test(password) },
    { id: "letter", label: "At least one letter", ok: /[a-zA-Z]/.test(password) },
  ];
}

export const passwordMeetsRules = (password: string) => passwordRules(password).every((r) => r.ok);
