import React, { useEffect, useState, useCallback } from "react";
import {
  FlatList,
  StyleSheet,
  Text,
  TextInput,
  View,
  Pressable,
  RefreshControl,
  useColorScheme,
} from "react-native";
import { MaterialCommunityIcons } from "@expo/vector-icons";

import { EmptyState } from "../components/EmptyState";
import { Screen } from "../components/Screen";
import { StatusBadge } from "../components/StatusBadge";
import { colors, radii, spacing } from "../constants/theme";
import { useAppDispatch, useAppSelector } from "../store/hooks";
import { setActiveBuses } from "../store/slices/busSlice";
import { fetchActiveFleet } from "../services/api";
import { storage } from "../services/storage";

export const OtherBusRoutesScreen = () => {
  const scheme = useColorScheme() === "dark" ? "dark" : "light";
  const theme = colors[scheme];

  const dispatch = useAppDispatch();
  const buses = useAppSelector((state) => state.bus.activeBuses);
  const [query, setQuery] = useState("");
  const [refreshing, setRefreshing] = useState(false);

  const loadFleet = useCallback(async () => {
    setRefreshing(true);
    try {
      const data = await fetchActiveFleet();
      const rawFleet = data?.fleet || (Array.isArray(data) ? data : []);
      const mapped = rawFleet.map((b) => ({
        busId: b.bus_id,
        busNumber: b.bus_number,
        routeName: b.route_name,
        status: (b.last_seen?.speed || 0) > 0 ? "Running" : "Boarding",
        occupancy: b.occupancy_rate || "0/56",
        currentStop: b.route_name
          ? b.route_name.split("-")[0].trim()
          : "Terminal",
        conductor: b.conductor_name,
      }));
      dispatch(setActiveBuses(mapped));
      await storage.saveActiveBuses(mapped);
    } catch (err) {
      // Keep cached active buses
    } finally {
      setRefreshing(false);
    }
  }, [dispatch]);

  useEffect(() => {
    loadFleet();
    const interval = setInterval(loadFleet, 15000);
    return () => clearInterval(interval);
  }, [loadFleet]);

  const filtered = (buses ?? []).filter(
    (bus) =>
      (bus.busNumber ?? "").toLowerCase().includes(query.toLowerCase()) ||
      (bus.routeName ?? "").toLowerCase().includes(query.toLowerCase()),
  );

  return (
    <Screen scroll={false}>
      <Text style={[styles.title, { color: theme.text }]}>
        Other Bus Routes
      </Text>

      {buses.length > 0 && (
        <TextInput
          placeholder="Search buses or routes"
          placeholderTextColor={theme.textMuted}
          value={query}
          onChangeText={setQuery}
          style={[
            styles.search,
            {
              backgroundColor: theme.surface,
              borderColor: theme.border,
              color: theme.text,
            },
          ]}
        />
      )}

      {filtered.length === 0 ? (
        <EmptyState
          title="No active buses"
          subtitle="Fleet data will appear here once the backend pushes active bus records."
        />
      ) : (
        <FlatList
          data={filtered}
          keyExtractor={(item) => item.busId}
          style={styles.list}
          renderItem={({ item }) => (
            <View
              style={[
                styles.card,
                { backgroundColor: theme.surface, borderColor: theme.border },
              ]}
            >
              <View style={styles.cardTop}>
                <View>
                  <Text style={[styles.busNumber, { color: theme.text }]}>
                    {item.busNumber}
                  </Text>
                  <Text style={[styles.routeName, { color: theme.textMuted }]}>
                    {item.routeName}
                  </Text>
                </View>
                <StatusBadge
                  label={item.status}
                  tone={
                    item.status === "Running"
                      ? "success"
                      : item.status === "Delayed"
                        ? "warning"
                        : item.status === "Stopped"
                          ? "danger"
                          : "info"
                  }
                />
              </View>
              <View style={styles.metaRow}>
                <View style={styles.metaItem}>
                  <MaterialCommunityIcons
                    name="seat-recline-normal"
                    size={18}
                    color={theme.primary}
                  />
                  <Text style={[styles.metaText, { color: theme.text }]}>
                    {item.occupancy}% occupancy
                  </Text>
                </View>
                <View style={styles.metaItem}>
                  <MaterialCommunityIcons
                    name="map-marker"
                    size={18}
                    color={theme.primary}
                  />
                  <Text style={[styles.metaText, { color: theme.text }]}>
                    {item.currentStop}
                  </Text>
                </View>
              </View>
            </View>
          )}
          ItemSeparatorComponent={() => <View style={{ height: spacing.md }} />}
        />
      )}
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
  list: { flex: 1 },
  search: {
    backgroundColor: colors.light.surface,
    borderRadius: radii.md,
    borderWidth: 1,
    borderColor: colors.light.border,
    padding: spacing.md,
    marginBottom: spacing.lg,
    color: colors.light.text,
  },
  card: {
    backgroundColor: colors.light.surface,
    borderRadius: radii.xl,
    padding: spacing.lg,
    borderWidth: 1,
    borderColor: colors.light.border,
  },
  cardTop: {
    flexDirection: "row",
    alignItems: "flex-start",
    justifyContent: "space-between",
  },
  busNumber: { color: colors.light.text, fontWeight: "900", fontSize: 18 },
  routeName: { color: colors.light.textMuted, marginTop: 4 },
  metaRow: {
    flexDirection: "row",
    gap: spacing.md,
    marginTop: spacing.md,
    flexWrap: "wrap",
  },
  metaItem: { flexDirection: "row", alignItems: "center" },
  metaText: { color: colors.light.text, marginLeft: 6, fontWeight: "700" },
});
