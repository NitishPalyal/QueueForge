import { google } from "googleapis";
import configKeys from "../../config/config.keys.ts";

const auth = new google.auth.OAuth2(
  configKeys.GOOGLE_CLIENT_ID,
  configKeys.GOOGLE_CLIENT_SECRET,
);

auth.setCredentials({
  refresh_token: configKeys.GOOGLE_REFRESH_TOKEN,
});

const gmail = google.gmail({
  version: "v1",
  auth,
});

export default gmail;
