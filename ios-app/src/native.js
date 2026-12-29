/* What the iPhone app can do that the website can't. index.html looks for
   window.QuillNative and leaves these out when it isn't there. */
import { registerPlugin, SystemBars, SystemBarsStyle } from '@capacitor/core';
import { Directory, Encoding, Filesystem } from '@capacitor/filesystem';
import { Haptics, ImpactStyle, NotificationType } from '@capacitor/haptics';
import { LocalNotifications } from '@capacitor/local-notifications';
import { Share } from '@capacitor/share';

/* ios/App/App/StorePlugin.swift */
const Store = registerPlugin('Store');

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

export function planReminders(time, texts, now = new Date()) {
  const [hour, minute] = time.split(':').map(Number);
  const plan = [];
  let pool = [];
  for (let day = 0; plan.length < DAYS_AHEAD; day++) {
    const at = new Date(now.getFullYear(), now.getMonth(), now.getDate() + day, hour, minute);
    if (at <= now) continue;
    /* Every quote gets a turn before any repeats. */
    if (pool.length === 0) pool = shuffled(texts);
    const { title, body } = pool.pop();
    plan.push({ id: plan.length + 1, title, body, schedule: { at } });
  }
  return plan;
}

async function schedule(time, texts) {
  const { display } = await LocalNotifications.requestPermissions();
  if (display !== 'granted') {
    localStorage.removeItem(TIME_KEY);
    await LocalNotifications.cancelAll();
    return false;
  }
  await LocalNotifications.cancelAll();
  localStorage.setItem(TIME_KEY, time);
  if (texts.length) await LocalNotifications.schedule({ notifications: planReminders(time, texts) });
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

window.QuillNative = {
  setTheme,
  tap: () => { Haptics.impact({ style: ImpactStyle.Light }).catch(() => {}); },
  saved: () => { Haptics.notification({ type: NotificationType.Success }).catch(() => {}); },
  shareText: (text) => Share.share({ text }),
  async shareFile(name, data) {
    const { uri } = await Filesystem.writeFile({ path: name, data, directory: Directory.Cache, encoding: Encoding.UTF8 });
    /* Closing the share menu without choosing counts as an error; it isn't one. */
    await Share.share({ files: [uri] }).catch(() => {});
  },
  /* Apple allows links to pay outside the app only on its United States store. */
  mayLinkToPayments: () => Store.country().then(({ country }) => country === 'USA', () => false),
  reminder: () => localStorage.getItem(TIME_KEY) || '',
  setReminder: (time, texts) => inTurn(() => schedule(time, texts)),
  clearReminder: () => inTurn(async () => {
    localStorage.removeItem(TIME_KEY);
    await LocalNotifications.cancelAll();
  })
};
