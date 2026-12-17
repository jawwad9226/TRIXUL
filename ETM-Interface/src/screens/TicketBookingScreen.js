// File: src/screens/TicketBookingScreen.js
// Purpose: Collects passenger details, calculates fare, and stores ticket history.
// Features: Smart 'From' chips (Previous/Current/Next), thumb-friendly +/- steppers, admin-managed Yojana concessions.
import React, { useEffect, useState } from "react";
import {
  Alert,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
  useColorScheme,
} from "react-native";
import { MaterialCommunityIcons } from "@expo/vector-icons";

import { EmptyState } from "../components/EmptyState";
import { PrimaryButton } from "../components/PrimaryButton";
import { Screen } from "../components/Screen";
import { SelectField } from "../components/SelectField";
import { StatusBadge } from "../components/StatusBadge";
import { colors, radii, spacing } from "../constants/theme";
import { storage } from "../services/storage";
import { useAppDispatch, useAppSelector } from "../store/hooks";
import {
  clearBookingStops,
  hydrateHistory,
  setPaymentMode,
  submitBooking,
  updateDraft,
  updatePassengerCounts,
  verifyOnlinePayment,
} from "../store/slices/ticketSlice";
import { issueTicket } from "../services/api";
import { calculateFare, totalPassengers } from "../utils/fare";
import { currency, timeLabel } from "../utils/format";
import { PrintedTicketModal } from "../components/PrintedTicketModal";

export const TicketBookingScreen = () => {
  const scheme = useColorScheme() === "dark" ? "dark" : "light";
  const isDark = scheme === "dark";
  const theme = colors[scheme];
  const dispatch = useAppDispatch();
  const route = useAppSelector((state) => state.route.route);
  const stops = route?.stops ?? [];
  const draft = useAppSelector((state) => state.ticket.draft);
  const paymentStatus = useAppSelector((state) => state.ticket.paymentStatus);
  const bookingStatus = useAppSelector((state) => state.ticket.bookingStatus);
  const currentTicket = useAppSelector((state) => state.ticket.currentTicket);
  const bookingError = useAppSelector((state) => state.ticket.bookingError);
  const profile = useAppSelector((state) => state.conductor.profile);
  const [isIssuing, setIsIssuing] = useState(false);
  const [printedTicketSlip, setPrintedTicketSlip] = useState(null);

  // Active Yojana concessions (admin-managed configuration)
  const activeYojnas = route?.activeYojnas ?? {
    mahilaSanman: true, // 50% discount for female passengers (Government scheme)
    seniorCitizen: true, // 100% concession for senior citizens (75+)
    childConcession: true, // 50% half-ticket for children (5-12 years)
  };

  useEffect(() => {
    storage
      .loadTicketHistory([])
      .then((history) => dispatch(hydrateHistory(history)))
      .catch(() => null);

    // Default boarding/destination stops when empty or when switching routes
    if (stops.length > 0) {
      const hasValidBoarding = stops.some(
        (s) => (s.stop_id || s.id) === draft.boardingStop,
      );
      if (!hasValidBoarding) {
        dispatch(
          updateDraft({ boardingStop: stops[0].stop_id || stops[0].id }),
        );
      }
      if (stops.length > 1) {
        const hasValidDest = stops.some(
          (s) => (s.stop_id || s.id) === draft.destinationStop,
        );
        if (!draft.destinationStop && !hasValidDest) {
          dispatch(
            updateDraft({
              destinationStop:
                stops[stops.length - 1].stop_id || stops[stops.length - 1].id,
            }),
          );
        }
      }
    }
  }, [dispatch, stops]);

  if (!route || stops.length === 0) {
    return (
      <Screen showBack backTitle="Dashboard">
        <EmptyState
          title="Route not loaded"
          subtitle="Please complete Route Initialization from the command center first."
        />
      </Screen>
    );
  }

  // Derive boarding stop index to offer smart previous, current, and next stop chips
  const currentStopIndex = Math.max(
    0,
    stops.findIndex(
      (s) =>
        (s.stop_id || s.id) === draft.boardingStop ||
        s.name === draft.boardingStop,
    ),
  );

  const prevStop = currentStopIndex > 0 ? stops[currentStopIndex - 1] : null;
  const currentStop = stops[currentStopIndex] || stops[0];
  const nextStop =
    currentStopIndex < stops.length - 1 ? stops[currentStopIndex + 1] : null;

  const quickStops = [
    prevStop && {
      key: "prev",
      stop: prevStop,
      icon: "chevron-double-left",
      tag: "Prev",
    },
    { key: "curr", stop: currentStop, icon: "crosshairs-gps", tag: "GPS" },
    nextStop && {
      key: "next",
      stop: nextStop,
      icon: "chevron-double-right",
      tag: "Next",
    },
  ].filter(Boolean);

  const passengerCounters = [
    { key: "adultMale", label: "Adult Male", visible: true },
    {
      key: "women",
      label: "Women",
      badge: "50% Off",
      badgeBg: isDark ? "#143a29" : "#dcfce7",
      badgeColor: isDark ? "#4ade80" : "#15803d",
      visible: activeYojnas.mahilaSanman,
    },
    {
      key: "seniors",
      label: "Seniors",
      badge: "75+ Free",
      badgeBg: isDark ? "#0f2c4c" : "#e0f2fe",
      badgeColor: isDark ? "#7dd3fc" : "#0369a1",
      visible: activeYojnas.seniorCitizen,
    },
    {
      key: "children",
      label: "Children",
      badge: "Half Fare",
      badgeBg: isDark ? "#3d2b0e" : "#fef3c7",
      badgeColor: isDark ? "#fbbf24" : "#b45309",
      visible: activeYojnas.childConcession,
    },
  ].filter((item) => item.visible);

  const fare = calculateFare(
    route,
    draft.boardingStop,
    draft.destinationStop,
    draft.passengerCounts,
  );
  const total = totalPassengers(draft.passengerCounts);
  const canPrint = draft.paymentMode === "cash" || paymentStatus === "success";
  const paymentAmount = fare.finalAmount;

  const startOnlinePayment = async () => {
    try {
      await dispatch(verifyOnlinePayment(paymentAmount)).unwrap();
    } catch {
      // reducer stores failed status
    }
  };

  const printTicket = async () => {
    if (total === 0) {
      Alert.alert("Select Passengers", "Please select at least 1 passenger.");
      return;
    }
    if (!draft.boardingStop || !draft.destinationStop) {
      Alert.alert(
        "Missing Stops",
        "Please select boarding and destination stops.",
      );
      return;
    }

    setIsIssuing(true);
    try {
      const payload = {
        shift_id: profile?.shiftId || profile?.shift || "shift-001",
        source_stop_id: draft.boardingStop,
        dest_stop_id: draft.destinationStop,
        passenger_count: total,
        total_fare: fare.finalAmount,
        payment_method: draft.paymentMode,
        timestamp: new Date().toISOString(),
      };

      let ticketId = `TKT-${Date.now().toString().slice(-6)}`;
      let isOfflineSaved = false;
      try {
        const response = await issueTicket(payload);
        if (response?.ticket_id) {
          ticketId = response.ticket_id;
        }
      } catch (apiErr) {
        // Save to offline batch queue for auto-sync when network returns
        isOfflineSaved = true;
        await storage.enqueueOfflineTicket({
          ticket_id: ticketId,
          source_stop_id: payload.source_stop_id,
          dest_stop_id: payload.dest_stop_id,
          passenger_count: payload.passenger_count,
          total_fare: payload.total_fare,
          payment_method: payload.payment_method,
          timestamp: payload.timestamp,
        });
      }

      await dispatch(submitBooking({ ticket_id: ticketId })).unwrap();

      const boardingStopObj = stops.find(
        (s) => (s.stop_id || s.id) === draft.boardingStop,
      );
      const destStopObj = stops.find(
        (s) => (s.stop_id || s.id) === draft.destinationStop,
      );

      setPrintedTicketSlip({
        ticket_id: ticketId,
        source_stop: boardingStopObj?.name || draft.boardingStop,
        dest_stop: destStopObj?.name || draft.destinationStop,
        passenger_count: total,
        passengerCounts: draft.passengerCounts,
        total_fare: fare.finalAmount,
        payment_method: draft.paymentMode,
        timestamp: payload.timestamp,
        busNumber: profile?.busNumber || "MH-30-AB-1234",
        shift_id: profile?.shiftId || "shift-001",
        conductorName: profile?.conductorName || "Active Conductor",
        conductorId: profile?.conductorId || "cond-1001",
        routeName: route?.route_name || "MSRTC State Highway Route",
      });
    } catch (error) {
      Alert.alert(
        "Booking failed",
        error instanceof Error ? error.message : "Unknown booking error",
      );
    } finally {
      setIsIssuing(false);
    }
  };

  const handleUpdateCount = (key, delta) => {
    const current = draft.passengerCounts?.[key] || 0;
    const nextVal = Math.max(0, current + delta);
    dispatch(updatePassengerCounts({ [key]: nextVal }));
  };

  return (
    <Screen showBack backTitle="Dashboard">
      {/* Screen Title */}
      <View style={styles.header}>
        <Text style={[styles.title, { color: theme.text }]}>
          Ticket Booking
        </Text>
        <StatusBadge
          label={draft.paymentMode.toUpperCase()}
          tone={draft.paymentMode === "cash" ? "info" : "success"}
        />
      </View>

      {/* Origin Stop Section with Smart Chips */}
      <View
        style={[
          styles.panel,
          { backgroundColor: theme.surface, borderColor: theme.border },
        ]}
      >
        <Text style={[styles.sectionTitle, { color: theme.text }]}>
          1. Boarding From
        </Text>

        {/* Quick Chips Row */}
        <View style={styles.chipRow}>
          {quickStops.map(({ key, stop, icon, tag }) => {
            const stopId = stop.stop_id || stop.id;
            const isActive = draft.boardingStop === stopId;
            return (
              <Pressable
                key={key}
                onPress={() => dispatch(updateDraft({ boardingStop: stopId }))}
                style={[
                  styles.quickChip,
                  {
                    backgroundColor: theme.surfaceAlt,
                    borderColor: theme.border,
                  },
                  isActive && {
                    backgroundColor: isDark
                      ? "#183255"
                      : colors.light.primarySoft,
                    borderColor: theme.primary,
                  },
                ]}
              >
                <MaterialCommunityIcons
                  name={icon}
                  size={15}
                  color={isActive ? theme.primary : theme.textMuted}
                />
                <Text
                  style={[
                    styles.quickChipText,
                    { color: theme.text },
                    isActive && { color: theme.primary },
                  ]}
                  numberOfLines={1}
                >
                  {stop.name} ({tag})
                </Text>
              </Pressable>
            );
          })}
        </View>

        {/* Full Dropdown for Boarding */}
        <SelectField
          title="Boarding From"
          value={draft.boardingStop}
          placeholder="Select boarding stop..."
          options={stops.map((stop, idx) => ({
            label: `Stop #${idx + 1}: ${stop.name}`,
            value: stop.stop_id || stop.id,
          }))}
          onValueChange={(value) =>
            dispatch(updateDraft({ boardingStop: value }))
          }
        />
      </View>

      {/* Destination Stop Section */}
      <View
        style={[
          styles.panel,
          { backgroundColor: theme.surface, borderColor: theme.border },
        ]}
      >
        <Text style={[styles.sectionTitle, { color: theme.text }]}>
          2. Destination To
        </Text>
        <SelectField
          title="Destination To"
          value={draft.destinationStop}
          placeholder="Select destination stop..."
          options={stops.map((stop, idx) => ({
            label: `Stop #${idx + 1}: ${stop.name}`,
            value: stop.stop_id || stop.id,
          }))}
          onValueChange={(value) =>
            dispatch(updateDraft({ destinationStop: value }))
          }
        />
      </View>

      {/* Passenger Count Section with Compact 2x2 Grid Steppers */}
      <View
        style={[
          styles.panel,
          { backgroundColor: theme.surface, borderColor: theme.border },
        ]}
      >
        <View style={styles.passengerHeaderRow}>
          <Text
            style={[
              styles.sectionTitle,
              { color: theme.text, marginBottom: 0 },
            ]}
          >
            3. Passenger Counts
          </Text>
          <Text
            style={[
              styles.totalBadge,
              {
                backgroundColor: isDark ? "#183255" : colors.light.primarySoft,
                color: theme.primary,
              },
            ]}
          >
            Total: {total} Passenger{total !== 1 ? "s" : ""}
          </Text>
        </View>

        <View style={styles.counterGrid}>
          {passengerCounters.map((item) => (
            <View
              key={item.key}
              style={[
                styles.counterCell,
                {
                  backgroundColor: theme.surfaceAlt,
                  borderColor: theme.border,
                },
              ]}
            >
              <View style={styles.counterCellHeader}>
                <Text
                  style={[styles.stepperTitle, { color: theme.text }]}
                  numberOfLines={1}
                >
                  {item.label}
                </Text>
                {item.badge ? (
                  <View
                    style={[
                      styles.schemeTag,
                      { backgroundColor: item.badgeBg },
                    ]}
                  >
                    <Text
                      style={[styles.schemeTagText, { color: item.badgeColor }]}
                    >
                      {item.badge}
                    </Text>
                  </View>
                ) : null}
              </View>

              <View
                style={[
                  styles.stepperActions,
                  { backgroundColor: theme.surface, borderColor: theme.border },
                ]}
              >
                <Pressable
                  onPress={() => handleUpdateCount(item.key, -1)}
                  style={styles.stepperBtn}
                  hitSlop={6}
                >
                  <MaterialCommunityIcons
                    name="minus"
                    size={18}
                    color={theme.text}
                  />
                </Pressable>
                <View
                  style={[
                    styles.stepperValBox,
                    {
                      backgroundColor: isDark ? "#07111f" : "#ffffff",
                      borderColor: theme.border,
                    },
                  ]}
                >
                  <Text style={[styles.stepperVal, { color: theme.text }]}>
                    {draft.passengerCounts?.[item.key] || 0}
                  </Text>
                </View>
                <Pressable
                  onPress={() => handleUpdateCount(item.key, 1)}
                  style={styles.stepperBtn}
                  hitSlop={6}
                >
                  <MaterialCommunityIcons
                    name="plus"
                    size={18}
                    color={theme.text}
                  />
                </Pressable>
              </View>
            </View>
          ))}
        </View>
      </View>

      {/* Payment Mode Selection */}
      <View
        style={[
          styles.panel,
          { backgroundColor: theme.surface, borderColor: theme.border },
        ]}
      >
        <Text style={[styles.sectionTitle, { color: theme.text }]}>
          4. Payment Mode
        </Text>
        <View style={styles.paymentRow}>
          <Pressable
            onPress={() => dispatch(setPaymentMode("cash"))}
            style={[
              styles.payModeBtn,
              { backgroundColor: theme.surfaceAlt, borderColor: theme.border },
              draft.paymentMode === "cash" && styles.payModeBtnActive,
            ]}
          >
            <MaterialCommunityIcons
              name="cash"
              size={24}
              color={draft.paymentMode === "cash" ? "#fff" : theme.text}
            />
            <Text
              style={[
                styles.payModeText,
                { color: theme.text },
                draft.paymentMode === "cash" && styles.payModeTextActive,
              ]}
            >
              Cash (Print)
            </Text>
          </Pressable>

          <Pressable
            onPress={() => dispatch(setPaymentMode("online"))}
            style={[
              styles.payModeBtn,
              { backgroundColor: theme.surfaceAlt, borderColor: theme.border },
              draft.paymentMode === "online" && styles.payModeBtnActive,
            ]}
          >
            <MaterialCommunityIcons
              name="qrcode-scan"
              size={22}
              color={draft.paymentMode === "online" ? "#fff" : theme.text}
            />
            <Text
              style={[
                styles.payModeText,
                { color: theme.text },
                draft.paymentMode === "online" && styles.payModeTextActive,
              ]}
            >
              UPI / QR
            </Text>
          </Pressable>
        </View>

        {draft.paymentMode === "online" && (
          <View
            style={[
              styles.onlinePayBox,
              { backgroundColor: scheme === "dark" ? "#10233b" : "#eef4ff" },
            ]}
          >
            <Text style={[styles.onlinePayTitle, { color: theme.text }]}>
              UPI Payment Verification
            </Text>
            <Text style={[styles.onlinePayAmount, { color: theme.primary }]}>
              {currency(paymentAmount)}
            </Text>
            <PrimaryButton
              title={
                paymentStatus === "success"
                  ? "✓ Payment Confirmed"
                  : "Verify UPI Received"
              }
              tone={paymentStatus === "success" ? "success" : "primary"}
              onPress={startOnlinePayment}
              loading={paymentStatus === "pending"}
            />
          </View>
        )}
      </View>

      {/* Fare Breakdown Card (High-Contrast Digital Console) */}
      <View style={styles.fareSummaryCard}>
        <View style={styles.fareSummaryRow}>
          <Text style={styles.fareSummaryLabel}>Journey:</Text>
          <Text style={styles.fareSummaryVal}>
            {fare.stopLabel || "Select Stops"}
          </Text>
        </View>
        <View style={styles.fareSummaryRow}>
          <Text style={styles.fareSummaryLabel}>Base Rate / Passenger:</Text>
          <Text style={styles.fareSummaryVal}>{currency(fare.baseFare)}</Text>
        </View>
        {fare.discount > 0 && (
          <View style={styles.fareSummaryRow}>
            <Text style={[styles.fareSummaryLabel, { color: "#4ade80" }]}>
              Yojana Concessions:
            </Text>
            <Text style={[styles.fareSummaryVal, { color: "#4ade80" }]}>
              -{currency(fare.discount)}
            </Text>
          </View>
        )}
        <View style={[styles.fareSummaryRow, styles.finalFareRow]}>
          <Text style={styles.finalFareLabel}>Total Fare to Collect:</Text>
          <Text style={styles.finalFareAmount}>
            {currency(fare.finalAmount)}
          </Text>
        </View>
      </View>

      {/* Issue Action Buttons */}
      <View style={styles.actionRow}>
        <View style={{ flex: 2 }}>
          <PrimaryButton
            title={
              isIssuing
                ? "Printing..."
                : `Print Ticket • ${currency(fare.finalAmount)}`
            }
            onPress={printTicket}
            loading={isIssuing}
            disabled={!canPrint || total === 0}
          />
        </View>
        <View style={{ flex: 1 }}>
          <PrimaryButton
            title="Reset"
            tone="secondary"
            onPress={() => dispatch(clearBookingStops())}
          />
        </View>
      </View>

      {/* Printed Ticket Thermal Slip Modal (Item 4) */}
      <PrintedTicketModal
        visible={Boolean(printedTicketSlip)}
        ticket={printedTicketSlip}
        isReprint={false}
        onClose={() => setPrintedTicketSlip(null)}
      />
    </Screen>
  );
};

const styles = StyleSheet.create({
  header: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    marginBottom: spacing.sm,
  },
  title: {
    fontSize: 20,
    fontWeight: "900",
    color: colors.light.text,
  },
  panel: {
    backgroundColor: colors.light.surface,
    borderRadius: radii.lg,
    padding: spacing.md,
    marginBottom: spacing.sm,
    borderWidth: 1,
    borderColor: colors.light.border,
  },
  sectionTitle: {
    fontSize: 14,
    fontWeight: "800",
    color: colors.light.text,
    marginBottom: spacing.xs,
  },
  chipRow: {
    flexDirection: "row",
    gap: 6,
    marginBottom: spacing.sm,
  },
  quickChip: {
    flex: 1,
    minWidth: 0,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 4,
    backgroundColor: colors.light.surfaceAlt,
    paddingVertical: 7,
    paddingHorizontal: 6,
    borderRadius: radii.sm,
    borderWidth: 1,
    borderColor: colors.light.border,
  },
  quickChipText: {
    flexShrink: 1,
    fontSize: 11,
    fontWeight: "700",
    color: colors.light.text,
  },
  passengerHeaderRow: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    marginBottom: spacing.sm,
  },
  totalBadge: {
    backgroundColor: colors.light.primarySoft,
    color: colors.light.primary,
    fontWeight: "800",
    fontSize: 11,
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: radii.sm,
  },
  counterGrid: {
    flexDirection: "row",
    flexWrap: "wrap",
    justifyContent: "space-between",
    rowGap: spacing.sm,
  },
  counterCell: {
    width: "48.5%",
    borderRadius: radii.md,
    borderWidth: 1,
    padding: spacing.sm,
    alignItems: "center",
    justifyContent: "space-between",
    gap: spacing.xs,
  },
  counterCellHeader: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    flexWrap: "wrap",
    gap: 4,
  },
  stepperTitle: {
    fontSize: 13,
    fontWeight: "700",
    color: colors.light.text,
  },
  schemeTag: {
    backgroundColor: "#dcfce7",
    paddingHorizontal: 5,
    paddingVertical: 1,
    borderRadius: 4,
  },
  schemeTagText: {
    color: "#15803d",
    fontSize: 9,
    fontWeight: "800",
  },
  stepperActions: {
    flexDirection: "row",
    alignItems: "center",
    alignSelf: "stretch",
    borderRadius: radii.sm,
    borderWidth: 1,
    overflow: "hidden",
  },
  stepperBtn: {
    width: 36,
    height: 34,
    alignItems: "center",
    justifyContent: "center",
  },
  stepperValBox: {
    flex: 1,
    height: 34,
    alignItems: "center",
    justifyContent: "center",
    borderLeftWidth: 1,
    borderRightWidth: 1,
  },
  stepperVal: {
    fontSize: 16,
    fontWeight: "900",
    textAlign: "center",
  },
  paymentRow: {
    flexDirection: "row",
    gap: spacing.sm,
    marginTop: spacing.xs,
  },
  payModeBtn: {
    flex: 1,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 6,
    paddingVertical: 11,
    borderRadius: radii.md,
    backgroundColor: colors.light.surfaceAlt,
    borderWidth: 1,
    borderColor: colors.light.border,
  },
  payModeBtnActive: {
    backgroundColor: colors.light.primary,
    borderColor: colors.light.primary,
  },
  payModeText: {
    fontWeight: "800",
    fontSize: 13,
    color: colors.light.text,
  },
  payModeTextActive: {
    color: "#fff",
  },
  onlinePayBox: {
    marginTop: spacing.sm,
    padding: spacing.md,
    borderRadius: radii.md,
    backgroundColor: colors.light.surfaceAlt,
    alignItems: "center",
  },
  onlinePayTitle: {
    fontSize: 13,
    color: colors.light.textMuted,
    fontWeight: "600",
  },
  onlinePayAmount: {
    fontSize: 22,
    fontWeight: "900",
    color: colors.light.text,
    marginVertical: spacing.xs,
  },
  fareSummaryCard: {
    backgroundColor: "#0b1f33",
    borderRadius: radii.lg,
    padding: spacing.md,
    marginBottom: spacing.sm,
  },
  fareSummaryRow: {
    flexDirection: "row",
    justifyContent: "space-between",
    marginBottom: 4,
  },
  fareSummaryLabel: {
    color: "#93a6bd",
    fontSize: 12,
  },
  fareSummaryVal: {
    color: "#fff",
    fontSize: 12,
    fontWeight: "600",
  },
  finalFareRow: {
    marginTop: 6,
    paddingTop: 6,
    borderTopWidth: 1,
    borderTopColor: "#20334d",
    alignItems: "center",
    marginBottom: 0,
  },
  finalFareLabel: {
    color: "#fff",
    fontSize: 15,
    fontWeight: "800",
  },
  finalFareAmount: {
    color: "#4ade80",
    fontSize: 20,
    fontWeight: "900",
  },
  actionRow: {
    flexDirection: "row",
    gap: spacing.sm,
    marginBottom: spacing.md,
  },
});
