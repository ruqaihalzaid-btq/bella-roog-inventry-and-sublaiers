/** The same rule as weak_password in supabase/schema.sql: passwords that are guessed first. */
const COMMON = ["password", "password1", "password123", "qwertyui", "qwerty123", "qwertyuiop", "abcd1234", "abc12345", "iloveyou", "admin123", "welcome1", "bellaroog", "bellaroog1", "bellaroog123", "a1234567", "aa123456", "11223344", "12341234", "1q2w3e4r"];

export function weakPassword(pw: string, phone: string): boolean {
  return (
    COMMON.includes(pw.toLowerCase()) ||
    /^(.)\1+$/.test(pw) ||
    "01234567890123456789".includes(pw) ||
    "98765432109876543210".includes(pw) ||
    (phone.length >= 8 && pw.includes(phone.slice(-8)))
  );
}
