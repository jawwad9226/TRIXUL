import React, { useCallback, useEffect, useRef, useState } from "react";
import {
  Pressable,
  StyleSheet,
  Text,
  View,
  useColorScheme,
} from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { MaterialCommunityIcons } from "@expo/vector-icons";

import { checkBackendConnection } from "../services/api";
import { colors, radii, spacing } from "../constants/theme";

const POLL_INTERVAL_MS = 30000;

export const BackendConnectionBanner = () => {
  const scheme = useColorScheme() === "dark" ? "dark" : "light";
  const palette = colors[scheme];
  const [status, setStatus] = useState("checking");
  const previousStatus = useRef("checking");
  const requestInProgress = useRef(false);
  const restoredTimer = useRef(null);

  const checkConnection = useCallback(async () => {
    if (requestInProgress.current) return;
    requestInProgress.current = true;
    try {
      await checkBackendConnection();
      const nextStatus =
        previousStatus.current === "offline" ? "restored" : "online";
      previousStatus.current = "online";
      setStatus(nextStatus);
      if (nextStatus === "restored") {
        clearTimeout(restoredTimer.current);
        restoredTimer.current = setTimeout(() => setStatus("online"), 5000);
      }
    } catch {
      clearTimeout(restoredTimer.current);
      previousStatus.current = "offline";
      setStatus("offline");
    } finally {
      requestInProgress.current = false;
    }
  }, []);

  useEffect(() => {
    checkConnection();
    const interval = setInterval(checkConnection, POLL_INTERVAL_MS);
    return () => {
      clearInterval(interval);
      clearTimeout(restoredTimer.current);
    };
  }, [checkConnection]);

  if (status === "online") return null;
  const isOffline = status === "offline";
  const isRestored = status === "restored";
  const foreground = isOffline
    ? scheme === "dark"
      ? "#ffe0e0"
      : "#7b1717"
    : palette.text;
  const background = isOffline
    ? scheme === "dark"
      ? "#3a191c"
      : "#fff0f0"
    : isRestored
      ? scheme === "dark"
        ? "#123323"
        : "#eaf8ef"
      : palette.surfaceAlt;
  const border = isOffline
    ? palette.danger
    : isRestored
      ? palette.success
      : palette.border;
  const message = isOffline
    ? "Can’t reach TRIXUL. Check your internet connection; changes may not sync."
    : isRestored
      ? "Connection restored. Your app is back online."
      : "Checking connection to TRIXUL…";

  return (
    <SafeAreaView edges={["top"]}>
      <View
        style={[
          styles.wrapper,
          { backgroundColor: background, borderColor: border },
        ]}
        accessibilityRole={isOffline ? "alert" : undefined}
        accessibilityLiveRegion={isOffline ? "assertive" : "polite"}
      >
        <MaterialCommunityIcons
          name={
            isOffline
              ? "wifi-off"
              : isRestored
                ? "wifi-check"
                : "cloud-sync-outline"
          }
          size={19}
          color={foreground}
        />
        <Text style={[styles.message, { color: foreground }]}>{message}</Text>
        {isOffline && (
          <Pressable
            onPress={checkConnection}
            accessibilityRole="button"
            accessibilityLabel="Retry backend connection"
            hitSlop={8}
          >
            <Text style={[styles.retry, { color: foreground }]}>Retry</Text>
          </Pressable>
        )}
      </View>
    </SafeAreaView>
  );
};

const styles = StyleSheet.create({
  wrapper: {
    flexDirection: "row",
    alignItems: "center",
    gap: spacing.sm,
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.sm,
    marginHorizontal: spacing.md,
    marginTop: spacing.xs,
    borderWidth: 1,
    borderRadius: radii.md,
  },
  message: { flex: 1, fontSize: 12, fontWeight: "600", lineHeight: 17 },
  retry: { fontSize: 13, fontWeight: "800", padding: spacing.xs },
});
