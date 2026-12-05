const { existsSync } = require('node:fs');

// On Windows this also works when the current environment cannot run taskkill.
const marker = process.env['TRAVEL_PLANNER_E2E_STOP'];
if (marker) {
  setInterval(() => {
    if (existsSync(marker)) process.exit(0);
  }, 100).unref();
}
