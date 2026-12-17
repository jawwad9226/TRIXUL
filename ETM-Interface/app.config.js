const fs = require("fs");
const path = require("path");

function readEnvFile(filePath) {
  if (!fs.existsSync(filePath)) return {};

  const entries = {};
  for (const rawLine of fs.readFileSync(filePath, "utf8").split(/\r?\n/)) {
    const line = rawLine.trim();
    if (!line || line.startsWith("#")) continue;
    const eqIndex = line.indexOf("=");
    if (eqIndex <= 0) continue;
    const key = line.slice(0, eqIndex).trim();
    let value = line.slice(eqIndex + 1).trim();
    if (
      (value.startsWith('"') && value.endsWith('"')) ||
      (value.startsWith("'") && value.endsWith("'"))
    ) {
      value = value.slice(1, -1);
    }
    if (key && value) entries[key] = value;
  }
  return entries;
}

const projectRoot = path.dirname(require.resolve("./package.json"));
const localEnv = readEnvFile(path.resolve(projectRoot, ".env"));

const apiBaseUrl =
  process.env.API_BASE_URL ||
  localEnv.API_BASE_URL ||
  process.env.EXPO_PUBLIC_API_BASE_URL ||
  process.env.EXPO_PUBLIC_API_URL ||
  localEnv.EXPO_PUBLIC_API_BASE_URL ||
  localEnv.EXPO_PUBLIC_API_URL ||
  "";

process.env.EXPO_PUBLIC_API_BASE_URL = apiBaseUrl;

module.exports = ({ config }) => ({
  ...config,
  extra: {
    ...(config.extra || {}),
    apiBaseUrl,
  },
});
