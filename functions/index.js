/* Tells people's iPhones when a friend request or an invite to a collection
   arrives or is sent again, and when someone adds a quote to a collection they're in. Also clears away the
   photo of a deleted quote.
   Talks to Apple directly, so the app needs no extra Firebase parts. */
const http2 = require('node:http2');
const { createHash, sign } = require('node:crypto');
const { initializeApp } = require('firebase-admin/app');
const { ServerValue } = require('firebase-admin/database');
const { onValueCreated, onValueDeleted, onValueWritten } = require('firebase-functions/v2/database');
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

async function phonesOf(db, uid) {
  return Object.keys((await db.child('pushTokens').orderByChild('uid').equalTo(uid).get()).val() || {});
}

/* messages: [{ phones, collapseId, payload }] */
async function sendAll(db, messages) {
  const authorization = 'bearer ' + appleToken();
  const session = http2.connect(APNS_HOST);
  session.on('error', (e) => logger.error('Could not reach Apple', e.message));
  try {
    await Promise.all(messages.flatMap(({ phones, collapseId, payload }) => phones.map(async (phone) => {
      try {
        const { status, reason } = await send(session, phone, authorization, collapseId, payload);
        if (status === 410 || reason === 'BadDeviceToken' || reason === 'DeviceTokenNotForTopic') {
          await db.child('pushTokens/' + phone).remove(); /* Quill was deleted from that phone */
        } else if (status !== 200) {
          logger.error('Apple refused a notification', { status, reason });
        }
      } catch (e) {
        logger.error('A notification was not sent', e.message);
      }
    })));
  } finally {
    session.close();
  }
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
  const phones = await phonesOf(db, toUid);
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
  await sendAll(db, [{ phones, collapseId: 'friend-' + fromUid, payload }]);
});

/* An invite to a collection, the first time and when it's sent again. */
exports.collectionInvitePush = onValueWritten({
  ref: '/users/{toUid}/collectionInvites/{cid}',
  region: 'us-central1',
  secrets: [APNS_KEY],
  maxInstances: 5
}, async (event) => {
  const { toUid, cid } = event.params;
  const invite = event.data.after.val();
  const before = event.data.before.val();
  if (!invite || (before && before.sentAt === invite.sentAt)) return;

  const db = event.data.after.ref.root;
  const phones = await phonesOf(db, toUid);
  if (!phones.length) return;

  const now = Date.now();
  const { committed } = await db.child('pushSent/' + toUid + '/invite-' + cid)
    .transaction((last) => (last && now - last < QUIET_MS ? undefined : ServerValue.TIMESTAMP));
  if (!committed) return;

  const from = String(invite.ownerName || 'Someone').slice(0, 60);
  const name = String(invite.name || 'a collection').slice(0, 60);
  const payload = {
    aps: {
      alert: {
        title: 'Collection invite',
        body: before ? from + ' is still waiting for you to answer their invite to ' + name + '.' : from + ' invited you to ' + name + '.'
      },
      sound: 'default'
    },
    page: 'collections'
  };
  /* Apple allows 64 characters here. */
  await sendAll(db, [{ phones, collapseId: ('invite-' + cid).slice(0, 64), payload }]);
});

/* Quotes one person adds to a collection within this long of the first count
   as one notification. It makes a sound once, then quietly updates its count. */
const GROUP_MS = 10 * 60 * 1000;
/* Before updating the count, wait this long in case more are on their way, as
   when someone adds a whole selection. Only the last one then sends. */
const SETTLE_MS = 4000;

exports.newQuotePush = onValueCreated({
  ref: '/collections/{cid}/quotes/{qid}',
  region: 'us-central1',
  secrets: [APNS_KEY],
  maxInstances: 5
}, async (event) => {
  const { cid } = event.params;
  const quote = event.data.val();
  /* restoredAt: a deleted quote was put back, which isn't news. */
  if (!quote || !quote.addedByUid || quote.restoredAt) return;
  const fromUid = quote.addedByUid;

  const db = event.data.ref.root;
  const [members, collectionName] = await Promise.all([
    db.child('collections/' + cid + '/members').get().then((s) => s.val() || {}),
    db.child('collections/' + cid + '/meta/name').get().then((s) => s.val())
  ]);
  if (!collectionName) return;
  const name = String((members[fromUid] || {}).name || quote.addedBy || 'Someone').slice(0, 60);
  const now = Date.now();

  const claims = await Promise.all(Object.keys(members).filter((uid) => uid !== fromUid).map(async (uid) => {
    const [phones, muted, blocked] = await Promise.all([
      phonesOf(db, uid),
      db.child('users/' + uid + '/muted').get().then((s) => s.val() || {}),
      db.child('users/' + uid + '/blocks/' + fromUid).get().then((s) => s.exists())
    ]);
    if (!phones.length || muted.all || muted[cid] || blocked) return null;
    const sent = db.child('pushSent/' + uid + '/' + cid + '/' + fromUid);
    const { snapshot } = await sent.transaction((last) => (
      last && now - last.since < GROUP_MS ? { since: last.since, count: last.count + 1 } : { since: now, count: 1 }
    ));
    return { phones, sent, ...snapshot.val() };
  }));
  let going = claims.filter(Boolean);

  if (going.some((g) => g.count > 1)) {
    const first = going.filter((g) => g.count === 1);
    const updates = going.filter((g) => g.count > 1);
    if (first.length) await sendAll(db, first.map(quoteMessage));
    await new Promise((resolve) => setTimeout(resolve, SETTLE_MS));
    going = (await Promise.all(updates.map(async (g) => {
      const latest = (await g.sent.get()).val();
      return latest && latest.since === g.since && latest.count === g.count ? g : null;
    }))).filter(Boolean);
  }
  if (going.length) await sendAll(db, going.map(quoteMessage));

  function quoteMessage({ phones, since, count }) {
    return {
      phones,
      /* Apple allows 64 characters here. */
      collapseId: 'quote-' + createHash('sha256').update([cid, fromUid, since].join()).digest('hex').slice(0, 40),
      payload: {
        aps: {
          alert: { title: 'New quote' + (count === 1 ? '' : 's'), body: name + ' added ' + (count === 1 ? 'a quote' : count + ' quotes') + ' to ' + collectionName },
          'thread-id': cid,
          ...(count === 1 ? { sound: 'default' } : { 'interruption-level': 'passive' })
        },
        page: 'collection/' + cid
      }
    };
  }
});

/* A deleted quote's photo. Quill removes it itself; this is
   for iPhones with an older version, which doesn't know about them. While the
   quote is in someone's Recently deleted list, they stay, in case it's put
   back. */
const hasMedia = (quote) => !!(quote && quote.photo);
const cleanup = { region: 'us-central1', maxInstances: 5 };
const exists = (node) => node.get().then((s) => s.exists());

exports.ownQuoteDeleted = onValueDeleted({ ref: '/users/{uid}/quotes/{qid}', ...cleanup }, async (event) => {
  if (!hasMedia(event.data.val())) return;
  const { uid, qid } = event.params;
  const user = event.data.ref.root.child('users/' + uid);
  if (await exists(user.child('deletedQuotes/' + qid)) || await exists(user.child('quotes/' + qid))) return;
  await user.child('media/' + qid).remove();
});

exports.collectionQuoteDeleted = onValueDeleted({ ref: '/collections/{cid}/quotes/{qid}', ...cleanup }, async (event) => {
  const quote = event.data.val();
  if (!hasMedia(quote)) return;
  const { cid, qid } = event.params;
  const db = event.data.ref.root;
  const collection = db.child('collections/' + cid);
  const members = (await collection.child('members').get()).val() || {};
  const kept = await Promise.all([...new Set([...Object.keys(members), quote.addedByUid])].filter(Boolean)
    .map((uid) => exists(db.child('users/' + uid + '/deletedQuotes/' + qid))));
  if (kept.includes(true) || await exists(collection.child('quotes/' + qid))) return;
  await collection.child('media/' + qid).remove();
});

exports.deletedQuoteErased = onValueDeleted({ ref: '/users/{uid}/deletedQuotes/{qid}', ...cleanup }, async (event) => {
  const { quote, cid } = event.data.val();
  if (!hasMedia(quote)) return;
  const { uid, qid } = event.params;
  const place = event.data.ref.root.child(cid ? 'collections/' + cid : 'users/' + uid);
  if (await exists(place.child('quotes/' + qid))) return;
  await place.child('media/' + qid).remove();
});
