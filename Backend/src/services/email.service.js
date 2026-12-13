import nodemailer from "nodemailer";
function send(to, subject, text) {
  const {
    EMAIL_HOST,
    EMAIL_USER,
    EMAIL_PASS,
    EMAIL_PORT,
    EMAIL_SECURE,
    EMAIL_FROM,
  } = process.env;
  if (!EMAIL_HOST || !EMAIL_USER || !EMAIL_PASS) return Promise.resolve();
  const transporter = nodemailer.createTransport({
    host: EMAIL_HOST,
    port: Number(EMAIL_PORT || 587),
    secure: EMAIL_SECURE === "true",
    auth: { user: EMAIL_USER, pass: EMAIL_PASS },
    connectionTimeout: 10000,
  });
  return transporter.sendMail({
    from: EMAIL_FROM || EMAIL_USER,
    to,
    subject,
    text,
  });
}
export function sendPasswordResetEmail(email, name, token) {
  const url = new URL("/reset-password", process.env.FRONTEND_URL);
  url.hash = new URLSearchParams({ token }).toString();
  return send(
    email,
    "Reset your FinChat AI password",
    "Use this link within 30 minutes to reset your password. Ignore this email if you did not request a reset.\n" +
      url,
  );
}
export function sendWelcomeEmail(email, name) {
  return send(
    email,
    "Welcome to FinChat AI",
    "Welcome, " + name + ". Your FinChat AI account is ready.",
  );
}
