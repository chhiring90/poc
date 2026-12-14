#!/usr/bin/env node
/**
 * One-off helper to connect the booking system to Zoho Meeting.
 *
 *   1. Go to the Zoho API console for your data centre
 *      (https://api-console.zoho.com, .eu, .in, .com.au …) → Add Client →
 *      "Self Client". Put its Client ID / Secret in .env as ZOHO_CLIENT_ID,
 *      ZOHO_CLIENT_SECRET, and set ZOHO_DC (com, eu, in, com.au …).
 *   2. In the Self Client, open "Generate Code", paste this scope list,
 *      pick 10 minutes, and copy the code it shows:
 *
 *      ZohoMeeting.meeting.CREATE,ZohoMeeting.meeting.READ,ZohoMeeting.meeting.DELETE,ZohoMeeting.manageOrg.READ
 *
 *   3. Run, within 10 minutes:
 *
 *      node --env-file=.env scripts/zoho-meeting-setup.mjs <code>
 *
 * It prints ZOHO_REFRESH_TOKEN, ZOHO_MEETING_ZSOID and
 * ZOHO_MEETING_PRESENTER_ID for you to paste into .env (and into your
 * hosting provider's environment variables). Nothing is saved or sent
 * anywhere else.
 */

const code = process.argv[2];
const { ZOHO_CLIENT_ID, ZOHO_CLIENT_SECRET } = process.env;
const dc = (process.env.ZOHO_DC || "com").replace(/^\.+/, "");

if (!code || !ZOHO_CLIENT_ID || !ZOHO_CLIENT_SECRET) {
  console.error(
    "Usage: node --env-file=.env scripts/zoho-meeting-setup.mjs <grant-code>\n" +
      "Needs ZOHO_CLIENT_ID and ZOHO_CLIENT_SECRET (and ZOHO_DC if not .com) in .env.",
  );
  process.exit(1);
}

const tokenResponse = await fetch(
  `https://accounts.zoho.${dc}/oauth/v2/token?` +
    new URLSearchParams({
      code,
      client_id: ZOHO_CLIENT_ID,
      client_secret: ZOHO_CLIENT_SECRET,
      grant_type: "authorization_code",
    }),
  { method: "POST" },
);
const token = await tokenResponse.json();
if (!token.refresh_token) {
  console.error("Zoho did not return a refresh token:", token);
  console.error("Check ZOHO_DC matches your account and that the code is under 10 minutes old.");
  process.exit(1);
}

const userResponse = await fetch(`https://meeting.zoho.${dc}/api/v2/user.json`, {
  headers: { Authorization: `Zoho-oauthtoken ${token.access_token}` },
});
const user = await userResponse.json().catch(() => ({}));
const details = user.userDetails ?? user;
const zsoid = details.zsoid ?? details.orgId ?? "";
const zuid = details.zuid ?? details.userId ?? "";

console.log("\nAdd these to .env:\n");
console.log(`ZOHO_REFRESH_TOKEN=${token.refresh_token}`);
console.log(`ZOHO_MEETING_ZSOID=${zsoid}`);
console.log(`ZOHO_MEETING_PRESENTER_ID=${zuid}`);
if (!zsoid || !zuid) {
  console.log("\nCould not read the organisation/user id automatically. Zoho replied:");
  console.log(JSON.stringify(user, null, 2));
  console.log(
    "\nIf Zoho Meeting says the API is not available on your plan, leave the ZOHO_MEETING_* values empty: bookings will use free Jitsi links instead.",
  );
}
