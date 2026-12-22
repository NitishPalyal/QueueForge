import nodemailer from "nodemailer";
import configKeys from "../../config/config.keys.ts";
import { logger } from "../../shared/logger.ts";

const transporter = nodemailer.createTransport({
  service: "gmail",
  auth: {
    type: "OAuth2",
    user: configKeys.GOOGLE_USER,
    clientId: configKeys.GOOGLE_CLIENT_ID,
    clientSecret: configKeys.GOOGLE_CLIENT_SECRET,
    refreshToken: configKeys.GOOGLE_REFRESH_TOKEN,
  },
});

transporter.verify().catch((err) => {
  logger.error("Email transporter verification failed", "mail.config", err);
});

export default transporter;
