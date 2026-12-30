/* Tells someone's iPhone when a friend request arrives, or is sent again.
   Talks to Apple directly, so the app needs no extra Firebase parts. */
const http2 = require('node:http2');
const { sign } = require('node:crypto');
const { initializeApp } = require('firebase-admin/app');
const { ServerValue } = require('firebase-admin/database');
const { onValueWritten } = require('firebase-functions/v2/database');
const { defineSecret, defineString } = require('firebase-functions/params');
const { logger } = require('firebase-functions');

initializeApp();

/* The .p8 file from Apple. The key's id is in .env.quill-230f3. */
const APNS_KEY = defineSecret('APNS_KEY');
const APNS_KEY_ID = defineString('APNS_KEY_ID');
const TEAM_ID = '5J6D9KXM34';
const BUNDLE_ID = 'com.quillquotebook.app';
const APNS_HOST = (process.env.FUNCTIONS_EMULATOR && process.env.APNS_TEST_HOST) || 'https://api.push.apple.com';

/* Resend turns on after 3 days (RESEND_AFTER_DAYS in index.html). The same
   person can't cause a second notification sooner, whatever their app does.
   An hour less, so a phone clock that's slightly off doesn't lose one. */
const QUIET_MS = (3 * 24 - 1) * 60 * 60 * 1000;

function appleToken() {
  const part = (data) => Buffer.from(JSON.stringify(data)).toString('base64url');
  const body = part({ alg: 'ES256', kid: APNS_KEY_ID.value() }) + '.' + part({ iss: TEAM_ID, iat: Math.floor(Date.now() / 1000) });
  return body + '.' + sign('sha256', Buffer.from(body), { key: APNS_KEY.value(), dsaEncoding: 'ieee-p1363' }).toString('base64url');
}

function send(session, phone, authorization, collapseId, payload) {
  return new Promise((resolve, reject) => {
    const request = session.request({
      ':method': 'POST',
      ':path': '/3/device/' + phone,
      authorization,
      'apns-topic': BUNDLE_ID,
      'apns-push-type': 'alert',
      'apns-priority': '10',
      'apns-expiration': String(Math.floor(Date.now() / 1000) + 24 * 60 * 60),
      'apns-collapse-id': collapseId
    });
    let status = 0;
    let text = '';
    request.setEncoding('utf8');
    request.setTimeout(10000, () => request.close(http2.constants.NGHTTP2_CANCEL));
    request.on('response', (headers) => { status = headers[':status']; });
    request.on('data', (chunk) => { text += chunk; });
    request.on('error', reject);
    request.on('close', () => {
      if (!status) { reject(new Error('Apple did not answer')); return; }
      let reason = '';
      try { reason = JSON.parse(text).reason || ''; } catch (e) { /* empty when it worked */ }
      resolve({ status, reason });
    });
    request.end(JSON.stringify(payload));
  });
}

exports.friendRequestPush = onValueWritten({
  ref: '/users/{toUid}/friendRequests/{fromUid}',
  region: 'us-central1',
  secrets: [APNS_KEY],
  maxInstances: 5
}, async (event) => {
  const { toUid, fromUid } = event.params;
  const request = event.data.after.val();
  const before = event.data.before.val();
  if (!request || (before && before.sentAt === request.sentAt)) return;

  const db = event.data.after.ref.root;
  const phones = Object.keys((await db.child('pushTokens').orderByChild('uid').equalTo(toUid).get()).val() || {});
  if (!phones.length) return;

  /* Claimed in one step, so two quick writes can't both send. */
  const now = Date.now();
  const { committed } = await db.child('pushSent/' + toUid + '/' + fromUid)
    .transaction((last) => (last && now - last < QUIET_MS ? undefined : ServerValue.TIMESTAMP));
  if (!committed) return;

  const name = String(request.name || 'Someone').slice(0, 60);
  const payload = {
    aps: {
      alert: {
        title: 'Friend request',
        body: before ? name + ' is still waiting for you to answer their friend request.' : name + ' wants to be your friend on Quill.'
      },
      sound: 'default'
    },
    page: 'friends'
  };
  const authorization = 'bearer ' + appleToken();
  const session = http2.connect(APNS_HOST);
  session.on('error', (e) => logger.error('Could not reach Apple', e.message));
  try {
    await Promise.all(phones.map(async (phone) => {
      try {
        const { status, reason } = await send(session, phone, authorization, 'friend-' + fromUid, payload);
        if (status === 410 || reason === 'BadDeviceToken' || reason === 'DeviceTokenNotForTopic') {
          await db.child('pushTokens/' + phone).remove(); /* Quill was deleted from that phone */
        } else if (status !== 200) {
          logger.error('Apple refused a notification', { status, reason });
        }
      } catch (e) {
        logger.error('A notification was not sent', e.message);
      }
    }));
  } finally {
    session.close();
  }
});
