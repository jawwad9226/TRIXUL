import { useContext, useEffect, useRef, useState } from "react";
import { StyleSheet, Text, View } from "react-native";
import { LanguageContext, translateText } from "../localization";
import { colors } from "../theme/colors";

const LEAFLET_STYLESHEET_ID = "swaym-yatri-leaflet-styles";

function loadLeafletStylesheet() {
  const existingLink = document.getElementById(LEAFLET_STYLESHEET_ID);
  if (existingLink?.sheet || existingLink?.dataset.loaded === "true") {
    return Promise.resolve();
  }
  if (existingLink?.dataset.failed === "true") {
    return Promise.reject(new Error("Leaflet stylesheet failed to load."));
  }

  const link = existingLink || document.createElement("link");
  return new Promise((resolve, reject) => {
    link.addEventListener(
      "load",
      () => {
        link.dataset.loaded = "true";
        resolve();
      },
      { once: true },
    );
    link.addEventListener(
      "error",
      () => {
        link.dataset.failed = "true";
        reject(new Error("Leaflet stylesheet failed to load."));
      },
      { once: true },
    );
    if (!existingLink) {
      link.id = LEAFLET_STYLESHEET_ID;
      link.rel = "stylesheet";
      link.href = "/leaflet/leaflet.css";
      document.head.appendChild(link);
    }
  });
}

function getCoordinate(item) {
  if (
    item?.latitude == null ||
    item?.longitude == null ||
    item.latitude === "" ||
    item.longitude === ""
  ) {
    return null;
  }
  const latitude = Number(item.latitude);
  const longitude = Number(item.longitude);
  if (
    !Number.isFinite(latitude) ||
    !Number.isFinite(longitude) ||
    latitude < -90 ||
    latitude > 90 ||
    longitude < -180 ||
    longitude > 180
  ) {
    return null;
  }
  return [latitude, longitude];
}

function renderMapData(L, map, markerLayer, routeLayer, buses, stops) {
  markerLayer.clearLayers();
  routeLayer.clearLayers();
  const validStops = stops
    .map((stop) => ({ stop, coordinate: getCoordinate(stop) }))
    .filter((entry) => entry.coordinate);
  const validBuses = buses
    .map((bus) => ({ bus, coordinate: getCoordinate(bus) }))
    .filter((entry) => entry.coordinate);
  const coordinates = [
    ...validStops.map((entry) => entry.coordinate),
    ...validBuses.map((entry) => entry.coordinate),
  ];
  if (!coordinates.length) return;

  const routeCoordinates = validStops.map((entry) => entry.coordinate);
  if (routeCoordinates.length > 1) {
    L.polyline(routeCoordinates, {
      color: colors.accentStrong,
      weight: 4,
      opacity: 0.8,
    }).addTo(routeLayer);
  }
  validStops.forEach(({ stop, coordinate }) => {
    L.circleMarker(coordinate, {
      radius: 5,
      color: colors.white,
      weight: 2,
      fillColor: colors.accentStrong,
      fillOpacity: 1,
    })
      .bindPopup(stop.stop_name || stop.name || "Route stop")
      .addTo(markerLayer);
  });
  const busIcon = L.divIcon({
    className: "swaym-bus-marker",
    html: '<span aria-hidden="true">🚌</span>',
    iconSize: [32, 32],
    iconAnchor: [16, 16],
  });
  validBuses.forEach(({ bus, coordinate }) => {
    L.marker(coordinate, { icon: busIcon })
      .bindPopup(
        `${bus.bus_registration || bus.bus_id || "Live bus"}${
          bus.current_stop_name ? ` · ${bus.current_stop_name}` : ""
        }`,
      )
      .addTo(markerLayer);
  });
  if (coordinates.length === 1) {
    map.setView(coordinates[0], 14);
  } else {
    map.fitBounds(L.latLngBounds(coordinates).pad(0.15), { maxZoom: 14 });
  }
}

export default function TransitMap({ buses = [], stops = [], tileUrl = "" }) {
  const language = useContext(LanguageContext);
  const mapElement = useRef(null);
  const mapRef = useRef(null);
  const leafletRef = useRef(null);
  const markerLayerRef = useRef(null);
  const routeLayerRef = useRef(null);
  const latestDataRef = useRef({ buses, stops });
  const [mapError, setMapError] = useState(null);
  const hasCoordinates = [...buses, ...stops].some(getCoordinate);

  useEffect(() => {
    latestDataRef.current = { buses, stops };
  }, [buses, stops]);

  useEffect(() => {
    if (!tileUrl || !hasCoordinates) return undefined;
    let active = true;
    let map;
    loadLeafletStylesheet()
      .then(() => import("leaflet"))
      .then((L) => {
        if (!active || !mapElement.current) return;
        const coordinates = [
          ...latestDataRef.current.stops.map(getCoordinate),
          ...latestDataRef.current.buses.map(getCoordinate),
        ].filter(Boolean);
        if (!coordinates.length) return;
        map = L.map(mapElement.current, {
          scrollWheelZoom: false,
          zoomControl: false,
        });
        L.control
          .zoom({
            zoomInTitle: translateText("Zoom in", language),
            zoomOutTitle: translateText("Zoom out", language),
          })
          .addTo(map);
        L.tileLayer(tileUrl, {
          attribution: translateText("Configured map tile provider", language),
        }).addTo(map);
        const markerLayer = L.layerGroup().addTo(map);
        const routeLayer = L.layerGroup().addTo(map);
        mapRef.current = map;
        leafletRef.current = L;
        markerLayerRef.current = markerLayer;
        routeLayerRef.current = routeLayer;
        renderMapData(
          L,
          map,
          markerLayer,
          routeLayer,
          latestDataRef.current.buses,
          latestDataRef.current.stops,
        );
        setMapError(null);
      })
      .catch((error) => {
        if (active) setMapError({ tileUrl, message: error.message });
      });

    return () => {
      active = false;
      map?.remove();
      if (mapRef.current === map) {
        mapRef.current = null;
        leafletRef.current = null;
        markerLayerRef.current = null;
        routeLayerRef.current = null;
      }
    };
  }, [hasCoordinates, language, tileUrl]);

  useEffect(() => {
    if (
      !mapRef.current ||
      !leafletRef.current ||
      !markerLayerRef.current ||
      !routeLayerRef.current
    ) {
      return;
    }
    renderMapData(
      leafletRef.current,
      mapRef.current,
      markerLayerRef.current,
      routeLayerRef.current,
      buses,
      stops,
    );
  }, [buses, stops]);

  const visibleError = !tileUrl
    ? "Map tiles are not configured. Set NEXT_PUBLIC_MAP_TILE_URL."
    : !hasCoordinates
      ? "Live map positions are not available for this route yet."
      : mapError?.tileUrl === tileUrl
        ? `Map could not be loaded: ${mapError.message}`
        : "";

  return (
    <View style={styles.container}>
      {visibleError ? (
        <Text accessibilityRole="alert" style={styles.error}>
          {translateText(visibleError, language)}
        </Text>
      ) : null}
      <View ref={mapElement} style={styles.map} />
      <Text style={styles.attribution}>
        {translateText(
          !tileUrl
            ? "Configure map tile attribution."
            : tileUrl.includes("openstreetmap.org")
              ? "Map data © OpenStreetMap contributors"
              : "Map tiles provided by the configured service",
          language,
        )}
      </Text>
    </View>
  );
}

const styles = StyleSheet.create({
  container: { gap: 6 },
  map: {
    width: "100%",
    height: 300,
    overflow: "hidden",
    borderRadius: 12,
    backgroundColor: colors.surfaceGreen,
  },
  error: {
    color: colors.dangerMuted,
    fontSize: 12,
    paddingVertical: 6,
  },
  attribution: { color: colors.textSubtle, fontSize: 10, textAlign: "right" },
});
