/**
 * Email Service
 * Handles sending emails using Nodemailer
 */

import nodemailer from "nodemailer";

/**
 * Create email transporter
 */
const createTransporter = () => {
  return nodemailer.createTransport({
    host: process.env.EMAIL_HOST || "smtp.ethereal.email",
    port: process.env.EMAIL_PORT || 587,
    secure: process.env.EMAIL_SECURE === "true",
    auth: {
      user: process.env.EMAIL_USER || "ethereal.user@ethereal.email",
      pass: process.env.EMAIL_PASS || "ethereal.pass",
    },
  });
};

/**
 * Send email
 * @param {Object} options - Email options
 */
export const sendEmail = async (options) => {
  try {
    const transporter = createTransporter();

    const mailOptions = {
      from: process.env.EMAIL_FROM || "FinChatBot <noreply@finchatbot.com>",
      to: options.to,
      subject: options.subject,
      html: options.html,
      text: options.text,
    };

    const info = await transporter.sendMail(mailOptions);

    return info;
  } catch {
    throw new Error("Failed to send email");
  }
};

export const sendPasswordResetEmail = async (email, name, resetToken) => {
  const url = new URL("/reset-password", process.env.FRONTEND_URL);
  url.hash = new URLSearchParams({ token: resetToken }).toString();
  return sendEmail({
    to: email,
    subject: "Reset your FinChat AI password",
    text: `Use this link within 30 minutes to reset your FinChat AI password. If you didn't request this change, ignore this message.\n\n${url}`,
  });
};

export const sendWelcomeEmail = async (email, name) => {
  const html = `
    <!DOCTYPE html>
    <html>
    <head>
      <style>
        body { font-family: Arial, sans-serif; line-height: 1.6; color: #333; }
        .container { max-width: 600px; margin: 0 auto; padding: 20px; }
        .header { background: linear-gradient(135deg, #667eea 0%, #764ba2 100%); color: white; padding: 30px; text-align: center; border-radius: 10px 10px 0 0; }
        .content { background: #f9f9f9; padding: 30px; border-radius: 0 0 10px 10px; }
        .footer { text-align: center; margin-top: 20px; color: #666; font-size: 12px; }
      </style>
    </head>
    <body>
      <div class="container">
        <div class="header">
          <h1>🎉 Welcome to FinChatBot!</h1>
        </div>
        <div class="content">
          <p>Hi ${name},</p>
          <p>Welcome to FinChatBot - Your financial document analysis platform!</p>
          <p>You can now:</p>
          <ul>
            <li>📄 Upload and analyze financial documents</li>
            <li>💬 Ask questions and get instant answers</li>
            <li>📊 Generate insights and analytical reports</li>
            <li>📈 Extract data from charts, tables, and scanned PDFs</li>
          </ul>
          <p>Get started by logging in to your account.</p>
        </div>
        <div class="footer">
          <p>© ${new Date().getFullYear()} FinChatBot. All rights reserved.</p>
        </div>
      </div>
    </body>
    </html>
  `;

  await sendEmail({
    to: email,
    subject: "Welcome to FinChatBot!",
    html,
    text: `Hi ${name}, Welcome to FinChatBot! Start analyzing your financial documents today.`,
  });
};
