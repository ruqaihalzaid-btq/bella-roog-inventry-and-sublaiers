import { supabase } from "./supabase";

/** A new recovery code for the signed-in person, shown once. Replaces any older code. */
export async function newRecoveryCode(password: string): Promise<string> {
  if (!supabase) throw new Error("Shared database is not set up");
  const { data, error } = await supabase.rpc("new_recovery_code", { current_password: password });
  if (error) throw new Error(error.message);
  return String(data);
}

/** After signing in: a code for someone who has none yet, or "". Never gets in the way of signing in. */
export async function firstRecoveryCode(password: string): Promise<string> {
  try {
    const { data, error } = await supabase!.rpc("has_recovery_code");
    return error || data ? "" : await newRecoveryCode(password);
  } catch {
    return "";
  }
}

/** Sets a new password with the recovery code. False if the number and code don't match. */
export async function resetWithCode(login: string, code: string, password: string): Promise<boolean> {
  const { data, error } = await supabase!.rpc("reset_password", { login, code, new_password: password });
  if (error) throw new Error(error.message);
  return data === true;
}
