import Constants from "expo-constants";

// Isolated-test auto OTP, driven by the app .env (MODE / FixedOTP / Otpscreenskip -> app.config.js -> extra).
// Active only when MODE=sandbox; otherwise null (normal OTP flow). The backend still verifies the code.
// Only the literal "true" (case-insensitive) enables skip, and FixedOTP must be exactly 6 digits.
export function getAutoVerifyOtp(): string | null {
  const extra = (Constants.expoConfig?.extra ?? {}) as { mode?: unknown; fixedOtp?: unknown; otpScreenSkip?: unknown };
  if (String(extra.mode ?? "").trim().toLowerCase() !== "sandbox") return null;
  const skip = String(extra.otpScreenSkip ?? "").trim().toLowerCase() === "true";
  const otp = String(extra.fixedOtp ?? "").trim();
  return skip && /^\d{6}$/.test(otp) ? otp : null;
}
