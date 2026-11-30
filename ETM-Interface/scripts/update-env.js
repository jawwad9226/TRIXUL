const fs = require("fs");
const os = require("os");
const path = require("path");

function getLocalIp() {
  const interfaces = os.networkInterfaces();

  for (const entries of Object.values(interfaces)) {
    for (const entry of entries || []) {
      if (entry && entry.family === "IPv4" && !entry.internal) {
        return entry.address;
      }
    }
  }

  return "localhost";
}

const localIp = getLocalIp();
const envPath = path.join(__dirname, "..", ".env");
const envContent = [
  `EXPO_PUBLIC_API_URL=https://trixul.onrender.com`,
  `EXPO_PUBLIC_API_BASE_URL=https://trixul.onrender.com`,
  `EXPO_PUBLIC_LOCAL_IP=${localIp}`,
  "",
].join("\n");

fs.writeFileSync(envPath, envContent, "utf8");
console.log(`Updated ${envPath} with http://${localIp}:8000`);
