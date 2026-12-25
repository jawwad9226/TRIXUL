const fs = require("node:fs");
const path = require("node:path");

function readEnvFile(filePath) {
  if (!fs.existsSync(filePath)) return {};

  return Object.fromEntries(
    fs
      .readFileSync(filePath, "utf8")
      .split(/\r?\n/)
      .map((line) =>
        line.match(
          /^\s*(?:export\s+)?([A-Za-z_][A-Za-z0-9_]*)\s*=\s*(.*?)\s*$/,
        ),
      )
      .filter(Boolean)
      .map(([, key, rawValue]) => {
        let value = rawValue;
        if (
          (value.startsWith('"') && value.endsWith('"')) ||
          (value.startsWith("'") && value.endsWith("'"))
        ) {
          value = value.slice(1, -1);
        } else {
          value = value.replace(/\s+#.*$/, "").trim();
        }
        return [key, value];
      }),
  );
}

const expoProjectRoot = path.dirname(require.resolve("./package.json"));
const localEnv = readEnvFile(path.resolve(expoProjectRoot, ".env"));
const appEnv = readEnvFile(path.resolve(expoProjectRoot, "..", ".env"));

const apiBaseUrl =
  process.env.API_BASE_URL ||
  localEnv.API_BASE_URL ||
  process.env.EXPO_PUBLIC_API_BASE_URL ||
  process.env.EXPO_PUBLIC_API_URL ||
  localEnv.EXPO_PUBLIC_API_BASE_URL ||
  localEnv.EXPO_PUBLIC_API_URL ||
  appEnv.API_BASE_URL ||
  appEnv.EXPO_PUBLIC_API_BASE_URL ||
  appEnv.EXPO_PUBLIC_API_URL ||
  "";

process.env.EXPO_PUBLIC_API_BASE_URL = apiBaseUrl;

const mapTileUrl =
  process.env.EXPO_PUBLIC_MAP_TILE_URL ||
  process.env.NEXT_PUBLIC_MAP_TILE_URL ||
  localEnv.EXPO_PUBLIC_MAP_TILE_URL ||
  localEnv.NEXT_PUBLIC_MAP_TILE_URL ||
  appEnv.EXPO_PUBLIC_MAP_TILE_URL ||
  appEnv.NEXT_PUBLIC_MAP_TILE_URL ||
  "";
const androidMapsApiKey =
  process.env.ANDROID_GOOGLE_MAPS_API_KEY ||
  localEnv.ANDROID_GOOGLE_MAPS_API_KEY ||
  appEnv.ANDROID_GOOGLE_MAPS_API_KEY ||
  "";

module.exports = ({ config }) => {
  const resolvedConfig = {
    ...config,
    plugins: [...(config.plugins || []), "expo-status-bar"],
    extra: {
      ...config.extra,
      apiBaseUrl,
      mapTileUrl,
    },
  };

  if (androidMapsApiKey) {
    resolvedConfig.android = {
      ...config.android,
      config: {
        ...config.android?.config,
        googleMaps: {
          ...config.android?.config?.googleMaps,
          apiKey: androidMapsApiKey,
        },
      },
    };
  }

  return resolvedConfig;
};
