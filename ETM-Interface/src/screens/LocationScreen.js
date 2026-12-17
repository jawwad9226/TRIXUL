import React, { useEffect, useRef, useState } from "react";
import { AppState, StyleSheet, Text, View, useColorScheme } from "react-native";
import { MaterialCommunityIcons } from "@expo/vector-icons";
import * as Location from "expo-location";

import { Screen } from "../components/Screen";
import { colors, radii, spacing } from "../constants/theme";
import { useAppDispatch, useAppSelector } from "../store/hooks";
import {
  setBusStatus,
  setBusLoading,
  setBusError,
} from "../store/slices/busSlice";
import { updateBusAssignment } from "../store/slices/conductorSlice";
import { sendHeartbeat } from "../services/api";

export const LocationScreen = () => {
  const scheme = useColorScheme() === "dark" ? "dark" : "light";
  const theme = colors[scheme];

  const dispatch = useAppDispatch();
  const profile = useAppSelector((state) => state.conductor.profile);
  const route = useAppSelector((state) => state.route.route);
  const status = useAppSelector((state) => state.bus.status);
  const [permissionMessage, setPermissionMessage] = useState(null);
  const [lastGps, setLastGps] = useState(null);
  const [syncStatus, setSyncStatus] = useState("idle"); // "idle" | "syncing" | "synced" | "queued"
  const reportingRef = useRef(false);
  const stops = route?.stops ?? [];

  useEffect(() => {
    let active = true;
    let timer = null;

    const captureAndSend = async () => {
      if (!profile?.shiftId && !profile?.shift) {
        setPermissionMessage(
          "No active shift found. Please complete initialization first.",
        );
        return;
      }
      if (reportingRef.current) return;

      reportingRef.current = true;
      setSyncStatus("syncing");

      try {
        const permission = await Location.requestForegroundPermissionsAsync();
        if (!active) return;

        if (permission.status !== "granted") {
          setPermissionMessage(
            "GPS permission is required to report live location.",
          );
          setSyncStatus("idle");
          return;
        }

        const position = await Location.getCurrentPositionAsync({
          accuracy: Location.Accuracy.Balanced,
        });

        const coords = {
          latitude: position.coords.latitude,
          longitude: position.coords.longitude,
        };
        setLastGps(coords);

        const payload = {
          shift_id: profile.shiftId || profile.shift || "shift-001",
          latitude: coords.latitude,
          longitude: coords.longitude,
          speed:
            Number.isFinite(position.coords.speed) && position.coords.speed >= 0
              ? Math.round(position.coords.speed * 3.6)
              : 0,
          timestamp: new Date().toISOString(),
        };

        // Send to backend and update Redux with real ETA from PostGIS
        const result = await sendHeartbeat(payload);
        if (active) {
          if (result?.bus_number && result.bus_number !== profile?.busNumber) {
            dispatch(
              updateBusAssignment({
                busNumber: result.bus_number,
                busId: result.bus_id,
              }),
            );
          }
          dispatch(
            setBusStatus({
              current_stop: result.current_stop,
              next_stop: result.next_stop,
              eta_minutes: result.eta_minutes,
              condition: result.condition,
              speed: payload.speed,
            }),
          );
          setSyncStatus("synced");
          setPermissionMessage(null);
        }
      } catch (error) {
        if (active) {
          setSyncStatus("queued");
          dispatch(setBusError(error.message));
          setPermissionMessage(
            error instanceof Error
              ? error.message
              : "Unable to send GPS report.",
          );
        }
      } finally {
        reportingRef.current = false;
      }
    };

    captureAndSend();
    // Re-send every 30 seconds while screen is open
    timer = setInterval(captureAndSend, 30000);

    const appStateSubscription = AppState.addEventListener(
      "change",
      (nextState) => {
        if (nextState === "active") captureAndSend();
      },
    );

    return () => {
      active = false;
      if (timer) clearInterval(timer);
      appStateSubscription.remove();
    };
  }, [dispatch, profile]);

  return (
    <Screen showBack backTitle="Dashboard">
      <Text style={[styles.title, { color: theme.text }]}>
        Current Location
      </Text>

      {/* Route Stop Visualization */}
      <View
        style={[
          styles.mapCard,
          {
            backgroundColor: theme.surface,
            borderColor: theme.border,
            borderWidth: 1,
          },
        ]}
      >
        <View style={styles.mapHeader}>
          <Text style={[styles.mapTitle, { color: theme.text }]}>
            Route stops
          </Text>
          <MaterialCommunityIcons
            name="map-marker-path"
            size={22}
            color={theme.primary}
          />
        </View>
        <View style={styles.routeTrack}>
          {stops.length === 0 ? (
            <Text style={[styles.emptyText, { color: theme.textMuted }]}>
              No stops loaded — run Initializer first.
            </Text>
          ) : (
            stops.map((stop, index) => (
              <View
                key={stop.stop_id || stop.id || index}
                style={styles.stopRow}
              >
                <View
                  style={[
                    styles.dot,
                    { backgroundColor: theme.border },
                    (stop.name || stop.stop_name) === status?.current_stop &&
                      styles.dotActive,
                  ]}
                />
                <View style={styles.stopInfo}>
                  <Text style={[styles.stopName, { color: theme.text }]}>
                    {stop.name || stop.stop_name}
                  </Text>
                  <Text
                    style={[styles.stopDistance, { color: theme.textMuted }]}
                  >
                    Stop {stop.index ?? index + 1}
                  </Text>
                </View>
              </View>
            ))
          )}
        </View>
      </View>

      {/* Live GPS Data Card */}
      <View
        style={[
          styles.card,
          {
            backgroundColor: theme.surface,
            borderColor: theme.border,
            borderWidth: 1,
          },
        ]}
      >
        <Text style={[styles.label, { color: theme.text }]}>
          Current GPS location
        </Text>
        {lastGps ? (
          <Text style={[styles.coords, { color: theme.primary }]}>
            {lastGps.latitude.toFixed(5)}, {lastGps.longitude.toFixed(5)}
          </Text>
        ) : (
          <Text style={[styles.coords, { color: theme.textMuted }]}>
            Awaiting GPS fix...
          </Text>
        )}
        <Text style={[styles.meta, { color: theme.text }]}>
          Current stop: {status?.current_stop ?? "—"}
        </Text>
        <Text style={[styles.meta, { color: theme.text }]}>
          Next stop: {status?.next_stop ?? "—"}
        </Text>
        <Text style={[styles.meta, { color: theme.text }]}>
          ETA: {status?.eta_minutes != null ? `${status.eta_minutes} min` : "—"}
        </Text>
        <Text style={[styles.meta, { color: theme.text }]}>
          Sync: {syncStatus}
        </Text>

        {permissionMessage ? (
          <Text
            style={[styles.meta, { color: colors.light.danger ?? "#dc2626" }]}
          >
            {permissionMessage}
          </Text>
        ) : null}
      </View>
    </Screen>
  );
};

const styles = StyleSheet.create({
  title: {
    color: colors.light.text,
    fontSize: 22,
    fontWeight: "900",
    marginBottom: spacing.md,
  },
  mapCard: {
    backgroundColor: colors.light.surface,
    borderRadius: radii.xl,
    padding: spacing.xl,
    marginBottom: spacing.lg,
  },
  mapHeader: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
  },
  mapTitle: { color: colors.light.text, fontWeight: "800" },
  routeTrack: { marginTop: spacing.lg },
  stopRow: {
    flexDirection: "row",
    alignItems: "center",
    marginBottom: spacing.md,
  },
  dot: {
    width: 12,
    height: 12,
    borderRadius: 6,
    backgroundColor: colors.light.border,
  },
  dotActive: { backgroundColor: colors.light.primary },
  stopInfo: { marginLeft: spacing.md },
  stopName: { color: colors.light.text, fontWeight: "700" },
  stopDistance: { color: colors.light.textMuted, fontSize: 12 },
  emptyText: { color: colors.light.textMuted, fontStyle: "italic" },
  card: {
    backgroundColor: colors.light.surface,
    borderRadius: radii.xl,
    padding: spacing.xl,
  },
  label: { color: colors.light.text, fontWeight: "700" },
  coords: {
    color: colors.light.primary,
    fontSize: 18,
    fontWeight: "900",
    marginTop: 8,
  },
  meta: { color: colors.light.textMuted, marginTop: 8 },
});
