const fs = require("node:fs");
const path = require("node:path");

const projectRoot = path.resolve(process.cwd());
const leafletDist = path.join(projectRoot, "node_modules", "leaflet", "dist");
const publicLeaflet = path.join(projectRoot, "public", "leaflet");

fs.mkdirSync(publicLeaflet, { recursive: true });
fs.copyFileSync(
  path.join(leafletDist, "leaflet.css"),
  path.join(publicLeaflet, "leaflet.css"),
);
fs.cpSync(
  path.join(leafletDist, "images"),
  path.join(publicLeaflet, "images"),
  { recursive: true },
);
