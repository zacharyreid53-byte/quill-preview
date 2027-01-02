/* What the iPhone app can do that the website can't. index.html looks for
   window.QuillNative and leaves these out when it isn't there. */
import { SystemBars, SystemBarsStyle, registerPlugin } from '@capacitor/core';
import { Directory, Encoding, Filesystem } from '@capacitor/filesystem';
import { Haptics, ImpactStyle, NotificationType } from '@capacitor/haptics';
import { LocalNotifications } from '@capacitor/local-notifications';
import { PushNotifications } from '@capacitor/push-notifications';
import { Share } from '@capacitor/share';

const TIME_KEY = 'quill.reminder.time';
/* iPhones keep at most 64 waiting notifications per app. They're topped up
   every time Quill is opened. */
const DAYS_AHEAD = 60;

let queue = Promise.resolve();

function shuffled(list) {
  const out = list.slice();
  for (let i = out.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [out[i], out[j]] = [out[j], out[i]];
  }
  return out;
}

/* fromDay(date) gives the quote from that day in an earlier year, or null. */
export function planReminders(time, texts, fromDay = () => null, now = new Date()) {
  const [hour, minute] = time.split(':').map(Number);
  const plan = [];
  let pool = [];
  for (let day = 0; plan.length < DAYS_AHEAD; day++) {
    const at = new Date(now.getFullYear(), now.getMonth(), now.getDate() + day, hour, minute);
    if (at <= now) continue;
    let text = fromDay(at);
    if (!text) {
      /* Every quote gets a turn before any repeats. */
      if (pool.length === 0) pool = shuffled(texts);
      text = pool.pop();
    }
    const { title, body } = text;
    plan.push({ id: plan.length + 1, title, body, schedule: { at } });
  }
  return plan;
}

async function schedule(time, texts, fromDay) {
  const { display } = await LocalNotifications.requestPermissions();
  if (display !== 'granted') {
    localStorage.removeItem(TIME_KEY);
    await LocalNotifications.cancelAll();
    return false;
  }
  await LocalNotifications.cancelAll();
  localStorage.setItem(TIME_KEY, time);
  if (texts.length) await LocalNotifications.schedule({ notifications: planReminders(time, texts, fromDay) });
  return true;
}

/* One change at a time, so a quick run of edits can't leave two sets behind. */
function inTurn(job) {
  const result = queue.then(job);
  queue = result.catch(() => {});
  return result;
}

/* The clock and battery follow the phone, so when Quill is set to the other
   mode they'd be dark on dark or light on light. Style names say what's behind
   them: Dark means light text. */
function setTheme(theme) {
  const style = { light: SystemBarsStyle.Light, dark: SystemBarsStyle.Dark }[theme] || SystemBarsStyle.Default;
  SystemBars.setStyle({ style }).catch(() => {});
}
setTheme(document.documentElement.dataset.theme);

/* Notifications sent from Firebase. iOS hands over an address for this phone, which
   index.html saves so functions/index.js knows where to send them. */
let onPhone = () => {};
let onOpenPage = null;
let openedPage = '';
function openWaiting() {
  if (!onOpenPage || !openedPage) return;
  onOpenPage(openedPage);
  openedPage = '';
}
PushNotifications.addListener('registration', ({ value }) => onPhone(value.toLowerCase()));
PushNotifications.addListener('registrationError', (e) => console.error('No push address', e.error));
PushNotifications.addListener('pushNotificationActionPerformed', ({ notification }) => {
  openedPage = (notification.data || {}).page || '';
  openWaiting();
});

/* The Home Screen widget. The iPhone side is ios/App/App/WidgetPlugin.swift. */
const homeWidget = registerPlugin('QuillWidget');
homeWidget.addListener('open', ({ page }) => {
  openedPage = page;
  openWaiting();
});

const push = {
  /* 'prompt' until they've been asked, then 'granted' or 'denied'. */
  state: async () => {
    const { receive } = await PushNotifications.checkPermissions();
    return receive === 'prompt-with-rationale' ? 'prompt' : receive;
  },
  ask: async () => (await PushNotifications.requestPermissions()).receive,
  /* Safe to call every time; the address can change after a restore. */
  start(gotPhone) {
    onPhone = gotPhone;
    return PushNotifications.register();
  },
  stop() { onPhone = () => {}; },
  /* Also called for the notification or widget that opened Quill, which can come first. */
  onOpen(go) {
    onOpenPage = go;
    openWaiting();
  }
};

window.QuillNative = {
  push,
  widget: {
    save: (library) => homeWidget.save({ json: JSON.stringify(library) }).catch((e) => console.error(e)),
    clear: () => homeWidget.clear().catch((e) => console.error(e))
  },
  setTheme,
  tap: () => { Haptics.impact({ style: ImpactStyle.Light }).catch(() => {}); },
  saved: () => { Haptics.notification({ type: NotificationType.Success }).catch(() => {}); },
  shareText: (text) => Share.share({ text }),
  async shareFile(name, data) {
    const { uri } = await Filesystem.writeFile({ path: name, data, directory: Directory.Cache, encoding: Encoding.UTF8 });
    /* Closing the share menu without choosing counts as an error; it isn't one. */
    await Share.share({ files: [uri] }).catch(() => {});
  },
  /* data is base64, which is how pictures reach the phone. */
  async sharePicture(name, data) {
    const { uri } = await Filesystem.writeFile({ path: name, data, directory: Directory.Cache });
    await Share.share({ files: [uri] }).catch(() => {});
  },
  reminder: () => localStorage.getItem(TIME_KEY) || '',
  setReminder: (time, texts, fromDay) => inTurn(() => schedule(time, texts, fromDay)),
  clearReminder: () => inTurn(async () => {
    localStorage.removeItem(TIME_KEY);
    await LocalNotifications.cancelAll();
  })
};
