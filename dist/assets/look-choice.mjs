// The new look is offered to teachers the administration invites (new-look-trial.sql).
// Both looks share this address and this session, so moving between them never asks for a password.
const KEY = 'yassarnahu-look';
const read = (store, key) => { try { return store.getItem(key); } catch { return null; } };
const write = (store, key, value) => { try { value ? store.setItem(key, value) : store.removeItem(key); } catch { /* storage blocked */ } };
export const rememberedLook = user => read(localStorage, `${KEY}:${user}`);
export const rememberLook = (user, look) => write(localStorage, `${KEY}:${user}`, look);

// Opened on purpose (?look=old), or remembered: the current look stays. Otherwise the choice page opens.
// The administration always has the choice: its settings page is where the trial is opened and closed.
export async function offerNewLook(client, user, admin = false) {
  if (new URLSearchParams(location.search).get('look') === 'old') write(sessionStorage, KEY, user);
  // Any failure, or a database without the trial, leaves the teacher exactly where he was.
  const { data, error } = admin ? await client.from('new_look_settings').select('audience').maybeSingle() : await client.rpc('new_look_allowed');
  if (error || (admin ? !data : data !== true)) return false;
  if (read(sessionStorage, KEY) === user || rememberedLook(user) === 'old') { showButton(user); return false; }
  location.assign('term2/');
  return true;
}
function showButton(user) {
  hideNewLookButton(); // «حلقتي» changes the account in place: the button always belongs to the account shown
  // A strip above the dashboard, in the page's flow: it never covers a save button.
  const strip = document.createElement('div'), button = document.createElement('button');
  strip.id = 'try-new-look'; strip.append(button);
  strip.style.cssText = 'display:flex;justify-content:center;background:#17866A';
  button.type = 'button'; button.textContent = 'جرّب الشكل الجديد';
  button.style.cssText = 'border:0;background:none;color:#fff;padding:9px 26px;font:600 15px/1.5 Alexandria,Tahoma,sans-serif;text-decoration:underline;text-underline-offset:5px;cursor:pointer';
  button.onclick = () => { write(sessionStorage, KEY, null); rememberLook(user, null); location.assign('term2/'); };
  document.body.prepend(strip);
}
export const hideNewLookButton = () => document.querySelector('#try-new-look')?.remove();
