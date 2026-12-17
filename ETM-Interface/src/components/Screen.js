// File: src/components/Screen.js
// Purpose: Standard page wrapper for safe-area, background, and uniform back-navigation.
// Imports: theme colors, spacing, and navigation hooks.
import React from "react";
import {
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
  useColorScheme,
} from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { useNavigation, useRoute } from "@react-navigation/native";
import { MaterialCommunityIcons } from "@expo/vector-icons";

import { colors, radii, spacing } from "../constants/theme";

export const Screen = ({
  children,
  scroll = true,
  showBack = false,
  backTitle = "Back to Dashboard",
  onBack,
  showNavigation = true,
}) => {
  const scheme = useColorScheme() === "dark" ? "dark" : "light";
  const navigation = useNavigation();
  const route = useRoute();

  const handleBack = () => {
    if (onBack) {
      onBack();
    } else if (navigation?.canGoBack && navigation.canGoBack()) {
      navigation.goBack();
    } else {
      navigation.navigate("Dashboard");
    }
  };

  const content = (
    <View style={styles.container}>
      {showBack && (
        <Pressable
          onPress={handleBack}
          style={({ pressed }) => [
            styles.backButton,
            {
              backgroundColor: pressed
                ? colors[scheme].surfaceAlt
                : colors[scheme].surface,
              borderColor: colors[scheme].border,
            },
          ]}
          hitSlop={10}
        >
          <MaterialCommunityIcons
            name="arrow-left"
            size={22}
            color={colors[scheme].text}
          />
          <Text style={[styles.backText, { color: colors[scheme].text }]}>
            {backTitle}
          </Text>
        </Pressable>
      )}
      {children}
    </View>
  );

  const tabs = [
    { name: "Dashboard", label: "Home", icon: "home-variant-outline" },
    { name: "TicketBooking", label: "Tickets", icon: "ticket-outline" },
    { name: "BusStatus", label: "Bus status", icon: "bus-clock" },
    { name: "TicketHistory", label: "History", icon: "history" },
    {
      name: "OtherBusRoutes",
      label: "More",
      icon: "dots-horizontal-circle-outline",
    },
  ];

  return (
    <SafeAreaView
      style={[styles.root, { backgroundColor: colors[scheme].background }]}
    >
      <View style={styles.page}>
        {scroll ? (
          <ScrollView
            style={styles.main}
            contentContainerStyle={styles.scrollContent}
            keyboardShouldPersistTaps="handled"
          >
            {content}
          </ScrollView>
        ) : (
          <View style={styles.main}>{content}</View>
        )}
        {showNavigation && (
          <View
            style={[
              styles.navigation,
              {
                backgroundColor: colors[scheme].surface,
                borderColor: colors[scheme].border,
              },
            ]}
            accessibilityRole="tablist"
          >
            {tabs.map((tab) => {
              const active =
                route.name === tab.name ||
                (tab.name === "OtherBusRoutes" &&
                  ["Updates", "EmergencyAlert", "Location"].includes(
                    route.name,
                  ));
              const color = active
                ? colors[scheme].primary
                : colors[scheme].textMuted;

              return (
                <Pressable
                  key={tab.name}
                  accessibilityRole="tab"
                  accessibilityState={{ selected: active }}
                  accessibilityLabel={tab.label}
                  onPress={() => navigation.navigate(tab.name)}
                  style={({ pressed }) => [
                    styles.navItem,
                    pressed && styles.navPressed,
                  ]}
                  hitSlop={4}
                >
                  <MaterialCommunityIcons
                    name={tab.icon}
                    size={21}
                    color={color}
                  />
                  <Text numberOfLines={1} style={[styles.navLabel, { color }]}>
                    {tab.label}
                  </Text>
                </Pressable>
              );
            })}
          </View>
        )}
      </View>
    </SafeAreaView>
  );
};

const styles = StyleSheet.create({
  root: { flex: 1, width: "100%" },
  page: { flex: 1, width: "100%" },
  main: { flex: 1 },
  scrollContent: { flexGrow: 1 },
  container: {
    flex: 1,
    width: "100%",
    maxWidth: Platform.OS === "web" ? 1200 : undefined,
    alignSelf: "center",
    paddingHorizontal: spacing.md,
    paddingTop: spacing.md,
    paddingBottom: spacing.lg,
  },
  backButton: {
    flexDirection: "row",
    alignItems: "center",
    alignSelf: "flex-start",
    paddingVertical: 6,
    paddingHorizontal: spacing.md,
    borderRadius: radii.md,
    borderWidth: 1,
    marginBottom: spacing.sm,
  },
  backText: {
    marginLeft: spacing.xs,
    fontSize: 14,
    fontWeight: "700",
  },
  navigation: {
    flexDirection: "row",
    borderTopWidth: 1,
    minHeight: 64,
    paddingHorizontal: 4,
    paddingTop: 6,
    paddingBottom: 4,
  },
  navItem: {
    flex: 1,
    minWidth: 0,
    minHeight: 48,
    alignItems: "center",
    justifyContent: "center",
    gap: 2,
    borderRadius: 10,
  },
  navPressed: { opacity: 0.7 },
  navLabel: { fontSize: 10, fontWeight: "700" },
});
