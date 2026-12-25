import MapView, { Marker, Polyline, UrlTile } from "react-native-maps";
import { useContext } from "react";
import { StyleSheet, Text, View } from "react-native";
import { LanguageContext, translateText } from "../localization";

function getCoordinate(item) {
  if (
    item?.latitude == null ||
    item?.longitude == null ||
    item.latitude === "" ||
    item.longitude === ""
  ) {
    return null;
  }
  const latitude = Number(item?.latitude);
  const longitude = Number(item?.longitude);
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
  return { latitude, longitude };
}

export default function TransitMap({ buses = [], stops = [], tileUrl = "" }) {
  const language = useContext(LanguageContext);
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

  if (coordinates.length === 0) {
    return (
      <View style={styles.empty}>
        <Text style={styles.emptyText}>
          {translateText(
            "Live map positions are not available for this route yet.",
            language,
          )}
        </Text>
      </View>
    );
  }

  const center = coordinates.reduce(
    (total, coordinate) => ({
      latitude: total.latitude + coordinate.latitude / coordinates.length,
      longitude: total.longitude + coordinate.longitude / coordinates.length,
    }),
    { latitude: 0, longitude: 0 },
  );

  return (
    <View style={styles.container}>
      <MapView
        initialRegion={{
          ...center,
          latitudeDelta: 0.12,
          longitudeDelta: 0.12,
        }}
        style={styles.map}
      >
        {tileUrl ? (
          <UrlTile
            maximumZ={19}
            urlTemplate={tileUrl.replace("{s}", "a")}
            zIndex={-1}
          />
        ) : null}
        {validStops.length > 1 ? (
          <Polyline
            coordinates={validStops.map((entry) => entry.coordinate)}
            strokeColor="#357764"
            strokeWidth={4}
          />
        ) : null}
        {validStops.map(({ stop, coordinate }) => (
          <Marker
            coordinate={coordinate}
            key={`stop-${stop.stop_id || stop.stop_name}`}
            pinColor="#357764"
            title={stop.stop_name || stop.name || "Route stop"}
          />
        ))}
        {validBuses.map(({ bus, coordinate }) => (
          <Marker
            coordinate={coordinate}
            key={`bus-${bus.bus_id}`}
            title={bus.bus_registration || bus.bus_id || "Live bus"}
            description={bus.current_stop_name || "Live bus location"}
          />
        ))}
      </MapView>
      <Text style={styles.attribution}>
        {translateText(
          !tileUrl
            ? "Map provided by the native map service"
            : tileUrl.includes("openstreetmap.org")
              ? "Map data © OpenStreetMap contributors"
              : "Map tiles provided by the configured service",
          language,
        )}
      </Text>
      {!tileUrl ? (
        <Text style={styles.notice}>
          {translateText(
            "Configure NEXT_PUBLIC_MAP_TILE_URL for a consistent tile layer.",
            language,
          )}
        </Text>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  container: { gap: 6 },
  map: {
    width: "100%",
    height: 300,
    borderRadius: 12,
  },
  empty: {
    minHeight: 120,
    justifyContent: "center",
    borderRadius: 12,
    backgroundColor: "#eaf3ed",
    padding: 16,
  },
  emptyText: { color: "#52645a", fontSize: 13, textAlign: "center" },
  attribution: { color: "#788780", fontSize: 10, textAlign: "right" },
  notice: { color: "#788780", fontSize: 10 },
});
