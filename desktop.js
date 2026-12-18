// Entry point used by the Tauri desktop app. Runs the API in a single process:
// no Redis (in-memory queue), data and logs in a writable per-user folder.
const fs = require('fs')
const path = require('path')

process.env.QUEUE_DRIVER = process.env.QUEUE_DRIVER || 'memory'
process.env.HOST = process.env.HOST || '127.0.0.1'

const dataDir = process.env.DATA_DIR || path.join(__dirname, 'desktop-data')
fs.mkdirSync(dataDir, { recursive: true })
process.env.USERS_DB_PATH = process.env.USERS_DB_PATH || path.join(dataDir, 'users.db')
process.env.LOG_DIR = process.env.LOG_DIR || path.join(dataDir, 'logs')

// Per-install JWT secret instead of the built-in default.
if (!process.env.JWT_SECRET) {
  const secretFile = path.join(dataDir, 'jwt-secret')
  if (!fs.existsSync(secretFile)) {
    fs.writeFileSync(secretFile, require('crypto').randomBytes(32).toString('hex'), { mode: 0o600 })
  }
  process.env.JWT_SECRET = fs.readFileSync(secretFile, 'utf8').trim()
}

// Single local user on a loopback-only API: a daily re-login adds nothing. (Default is 24h.)
process.env.JWT_EXPIRATION = process.env.JWT_EXPIRATION || '3650d'

// The swagger file is looked up relative to the working directory.
process.chdir(__dirname)

const { register } = require('./Auth')
// Matches the default credentials prefilled on the frontend's login page.
const desktopUser = process.env.DESKTOP_USER || 'tlabs'
try {
  register(desktopUser, process.env.DESKTOP_PASSWORD || desktopUser)
  console.log(`Created local user "${desktopUser}"`)
} catch (err) {
  if (err.message !== 'Username already exists') throw err
}

// Exit with the desktop app. Tauri kills this process on a normal quit, but not when the
// app crashes or is killed; an orphaned API would keep the port and break the next launch.
const parentPid = process.ppid
setInterval(() => {
  if (process.ppid !== parentPid) process.exit(0)
}, 1000).unref()

require('./server')
