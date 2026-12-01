const fs = require('node:fs');
const path = require('node:path');

function readEnvFile(filePath) {
  if (!fs.existsSync(filePath)) return {};

  return Object.fromEntries(
    fs.readFileSync(filePath, 'utf8')
      .split(/\r?\n/)
      .map((line) => line.match(/^\s*(?:export\s+)?([A-Za-z_][A-Za-z0-9_]*)\s*=\s*(.*?)\s*$/))
      .filter(Boolean)
      .map(([, key, rawValue]) => {
        let value = rawValue;
        if ((value.startsWith('"') && value.endsWith('"')) || (value.startsWith("'") && value.endsWith("'"))) {
          value = value.slice(1, -1);
        } else {
          value = value.replace(/\s+#.*$/, '').trim();
        }
        return [key, value];
      }),
  );
}

const expoProjectRoot = path.dirname(require.resolve('./package.json'));
const localEnv = readEnvFile(path.resolve(expoProjectRoot, '.env'));
const parentLocalEnv = readEnvFile(path.resolve(expoProjectRoot, '..', '.env.local'));
const parentEnv = readEnvFile(path.resolve(expoProjectRoot, '..', '.env'));

const apiBaseUrl = process.env.EXPO_PUBLIC_API_BASE_URL
  || process.env.EXPO_PUBLIC_API_URL
  || localEnv.EXPO_PUBLIC_API_BASE_URL
  || localEnv.EXPO_PUBLIC_API_URL
  || parentLocalEnv.EXPO_PUBLIC_API_BASE_URL
  || parentLocalEnv.NEXT_PUBLIC_API_BASE_URL
  || parentEnv.EXPO_PUBLIC_API_BASE_URL
  || parentEnv.NEXT_PUBLIC_API_BASE_URL
  || 'http://localhost:8000';

process.env.EXPO_PUBLIC_API_BASE_URL = apiBaseUrl;

module.exports = ({ config }) => config;
