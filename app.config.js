// Wraps app.json. Maps the isolated-test OTP keys from .env (MODE, FixedOTP, Otpscreenskip) into `extra`.
// Nothing is emitted unless MODE=sandbox, so a non-sandbox config never carries the OTP.
module.exports = ({ config }) => {
  const sandbox = String(process.env.MODE || "").trim().toLowerCase() === "sandbox";
  return {
    ...config,
    extra: {
      ...config.extra,
      ...(sandbox
        ? { mode: "sandbox", fixedOtp: process.env.FixedOTP || "", otpScreenSkip: process.env.Otpscreenskip || "" }
        : {}),
    },
  };
};
