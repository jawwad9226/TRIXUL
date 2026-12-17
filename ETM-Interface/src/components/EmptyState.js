// File: src/components/EmptyState.js
// Purpose: Shared fallback view for empty lists or missing data.
// Imports: theme colors and spacing.
// Behavior: Screens use it when there is nothing to render yet.
import React from "react";
import { StyleSheet, Text, View, useColorScheme } from "react-native";

import { colors, spacing } from "../constants/theme";

export const EmptyState = ({ title, subtitle }) => {
  const scheme = useColorScheme() === "dark" ? "dark" : "light";
  const theme = colors[scheme];

  return (
    <View style={styles.wrap}>
      <Text style={[styles.title, { color: theme.text }]}>{title}</Text>
      <Text style={[styles.subtitle, { color: theme.textMuted }]}>
        {subtitle}
      </Text>
    </View>
  );
};

const styles = StyleSheet.create({
  wrap: {
    alignItems: "center",
    justifyContent: "center",
    paddingVertical: spacing.xxl,
  },
  title: { color: colors.light.text, fontWeight: "800", fontSize: 18 },
  subtitle: {
    color: colors.light.textMuted,
    textAlign: "center",
    marginTop: spacing.sm,
    maxWidth: 280,
  },
});
