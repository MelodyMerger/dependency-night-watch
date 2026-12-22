import path from 'node:path';

export const config = {
  GEMINI_API_KEY: process.env.GEMINI_API_KEY || "",
  WATCH_MODEL: process.env.WATCH_MODEL || "gemini-3.5-flash-lite",
  TIRION_BIN: process.env.TIRION_BIN || "tirion",
  TIRION_MODEL: process.env.TIRION_MODEL || "gemini-3.5-flash",
  TARGET_DIR: path.resolve(process.env.TARGET_DIR || 'work/target'),
  CYCLE_MINUTES: Number.parseInt(process.env.CYCLE_MINUTES || "15", 10),
  NIGHT_HOURS: Number.parseInt(process.env.NIGHT_HOURS || "7", 10),
  SONAR_TOKEN: process.env.SONAR_TOKEN || "",
  SONAR_PROJECT_KEY: process.env.SONAR_PROJECT_KEY || ""
};

export default config;
