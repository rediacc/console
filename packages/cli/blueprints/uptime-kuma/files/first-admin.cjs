/**
 * Makes the first admin of Uptime Kuma, which offers only a setup page for that.
 *
 * The page sends one event over the socket of the app, and this script sends the same one. It then signs in with the new account, so an account that somebody else made first counts as a failure. It runs in the image of the app, which brings the client library.
 */

const { writeSync } = require('node:fs');
const { io } = require('socket.io-client');

const USER = 'admin';
const LIMIT_MS = 60_000;
const password = process.env.ADMIN_PASSWORD ?? '';
const socket = io(process.env.APP_ADDRESS, { reconnection: false });

function finish(code, text) {
  writeSync(1, `${password ? text.replaceAll(password, '(password)') : text}\n`);
  socket.close();
  process.exit(code);
}

const send = (event, ...values) =>
  new Promise((resolve) => {
    socket.emit(event, ...values, resolve);
  });

/** The app takes events only a moment after the connection, and drops earlier ones. This one is a plain question, so it is asked again until an answer comes. */
function needsSetup() {
  return new Promise((resolve) => {
    const ask = () => socket.emit('needSetup', resolve);
    setInterval(ask, 1000);
    ask();
  });
}

async function makeAdmin() {
  if (await needsSetup()) {
    const made = await send('setup', USER, password);
    if (!made.ok) finish(1, `The app refused the setup: ${made.msg}`);
  }
  const login = await send('login', { username: USER, password, token: '' });
  if (login.ok) finish(0, 'The first admin is ready.');
  finish(1, 'The first admin cannot sign in with the password of this app.');
}

if (password === '') finish(1, 'The setting ADMIN_PASSWORD is missing.');
setTimeout(() => finish(1, 'The app gave no answer in time.'), LIMIT_MS);
socket.on('connect_error', (error) => finish(1, `The app does not answer: ${error.message}`));
socket.on('connect', () => {
  makeAdmin().catch((error) => finish(1, `The setup failed: ${error.message}`));
});
