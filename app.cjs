// Startup file for Phusion Passenger (cPanel "Setup Node.js App" / DirectAdmin Node.js selector).
// Passenger loads startup files with require(); this CommonJS shim imports the ES-module server.
import('./server/server.js').catch((err) => {
  console.error('[raers] failed to start:', err);
  process.exit(1);
});
