import { useContext, useEffect, useState } from "react";
import {
  Animated,
  Modal,
  Pressable,
  StyleSheet,
  Text,
  TextInput,
  View,
  useWindowDimensions,
} from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { LanguageContext, translateText } from "../localization";

const guideSteps = [
  {
    title: "Choose your stops",
    description: "Select a starting stop.",
    screen: "search",
  },
  {
    title: "Choose your destination",
    description: "Choose where you want to go.",
    screen: "search",
  },
  {
    title: "Find the right bus",
    description: "Compare buses and arrival times.",
    screen: "results",
  },
  {
    title: "Follow your trip",
    description: "Track the bus along its route.",
    screen: "tracking",
  },
];

export default function HowToUseGuide({ visible, onClose }) {
  const language = useContext(LanguageContext);
  const { width } = useWindowDimensions();
  const [step, setStep] = useState(0);
  const [transition] = useState(() => new Animated.Value(1));
  const [busProgress] = useState(() => new Animated.Value(0));
  const currentStep = guideSteps[step];
  const t = (text) => translateText(text, language);
  const travelDistance = Math.min(500, Math.max(100, width - 140));

  useEffect(() => {
    if (!visible) return undefined;
    transition.setValue(0);
    const animation = Animated.timing(transition, {
      toValue: 1,
      duration: 220,
      useNativeDriver: true,
    });
    animation.start();
    return () => animation.stop();
  }, [step, transition, visible]);

  useEffect(() => {
    if (!visible || currentStep.screen !== "tracking") {
      busProgress.setValue(0);
      return undefined;
    }
    const animation = Animated.loop(
      Animated.sequence([
        Animated.timing(busProgress, {
          toValue: 1,
          duration: 1800,
          useNativeDriver: true,
        }),
        Animated.timing(busProgress, {
          toValue: 0,
          duration: 1800,
          useNativeDriver: true,
        }),
      ]),
    );
    animation.start();
    return () => animation.stop();
  }, [busProgress, currentStep.screen, visible]);

  const close = () => {
    setStep(0);
    onClose();
  };

  return (
    <Modal
      animationType="fade"
      onRequestClose={close}
      visible={visible}
    >
      <SafeAreaView style={styles.page}>
        <View style={styles.header}>
          <View style={styles.brandGroup}>
            <View style={styles.brandMark}>
              <Text style={styles.brandMarkText}>s</Text>
            </View>
            <Text style={styles.brand}>Swaym Yatri</Text>
          </View>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={t("Close guide")}
            hitSlop={8}
            onPress={close}
            style={styles.closeButton}
          >
            <Text style={styles.closeText}>×</Text>
          </Pressable>
        </View>

        <View style={styles.content}>
          <View style={styles.stepHeader}>
            <Text style={styles.stepCount}>
              {t(`STEP ${step + 1} OF ${guideSteps.length}`)}
            </Text>
            <Text style={styles.demoBadge}>{t("Demo")}</Text>
          </View>

          <Animated.View
            style={[
              currentStep.screen === "tracking"
                ? styles.trackingDemoCard
                : styles.demoCard,
              currentStep.screen === "search" && styles.searchDemoCard,
              {
                opacity: transition,
                transform: [
                  {
                    translateY: transition.interpolate({
                      inputRange: [0, 1],
                      outputRange: [10, 0],
                    }),
                  },
                ],
              },
            ]}
          >
            {currentStep.screen === "search" ? (
              <View style={styles.stopFields}>
                <View style={styles.demoStopSelector}>
                  <Text style={styles.fieldLabel}>{t("From")}</Text>
                  <View
                    style={[
                      styles.stopSelectButton,
                      step === 0 && styles.highlightedField,
                    ]}
                  >
                    <Text style={styles.stopSelectValue}>
                      {t(step === 0 ? "Any stop" : "Central Station")}
                    </Text>
                    <Text style={styles.stopSelectChevron}>⌄</Text>
                  </View>
                  {step === 0 ? (
                    <View style={styles.inlineStopSuggestions}>
                      <TextInput
                        editable={false}
                        placeholder={t("Type a stop name")}
                        placeholderTextColor="#7b8c91"
                        style={styles.demoStopSearchInput}
                        value="Central"
                      />
                      <Text style={styles.suggestionHeading}>
                        {t("Recent stops")}
                      </Text>
                      {["Central Station", "City Park", "Riverside Market"].map(
                        (stop, index) => (
                          <View
                            key={stop}
                            style={[
                              styles.stopOption,
                              index === 0 && styles.highlightedSuggestion,
                            ]}
                          >
                            <Text style={styles.stopOptionText}>
                              {t(stop)}
                            </Text>
                          </View>
                        ),
                      )}
                    </View>
                  ) : null}
                </View>
                <View style={styles.swapButton}>
                  <Text style={styles.swapButtonText}>⇅</Text>
                </View>
                <View style={[styles.demoStopSelector, styles.toSelector]}>
                  <Text style={styles.fieldLabel}>{t("To")}</Text>
                  <View
                    style={[
                      styles.stopSelectButton,
                      step === 1 && styles.highlightedField,
                    ]}
                  >
                    <Text style={styles.stopSelectValue}>
                      {t(step === 1 ? "Any stop" : "Select stop")}
                    </Text>
                    <Text style={styles.stopSelectChevron}>⌄</Text>
                  </View>
                  {step === 1 ? (
                    <View style={styles.inlineStopSuggestions}>
                      <TextInput
                        editable={false}
                        placeholder={t("Type a stop name")}
                        placeholderTextColor="#7b8c91"
                        style={styles.demoStopSearchInput}
                        value="Riverside"
                      />
                      <Text style={styles.suggestionHeading}>
                        {t("Suggestions")}
                      </Text>
                      {["Riverside Market", "City Park", "Central Station"].map(
                        (stop, index) => (
                          <View
                            key={stop}
                            style={[
                              styles.stopOption,
                              index === 0 && styles.highlightedSuggestion,
                            ]}
                          >
                            <Text style={styles.stopOptionText}>
                              {t(stop)}
                            </Text>
                          </View>
                        ),
                      )}
                    </View>
                  ) : null}
                </View>
                <View style={styles.searchButtonWrap}>
                  <Text style={styles.demoSearchText}>{t("Find buses")}</Text>
                </View>
              </View>
            ) : null}

            {currentStep.screen === "results" ? (
              <View style={styles.resultsDemo}>
                <View style={styles.resultsHeader}>
                  <View style={styles.resultsCopy}>
                    <Text style={styles.resultsTitle}>{t("Choose a bus")}</Text>
                    <Text style={styles.secondaryText}>
                      {t("Central Station")} → {t("Riverside Market")}
                    </Text>
                  </View>
                  <View style={styles.editStopsButton}>
                    <Text style={styles.editStopsText}>{t("Edit stops")}</Text>
                  </View>
                </View>
                <View style={styles.resultRouteCard}>
                  <View style={styles.resultRouteHeading}>
                    <View style={styles.resultsCopy}>
                      <Text style={styles.routeName}>{t("Route 12")}</Text>
                      <Text style={styles.secondaryText}>
                        {t("Central Station")} → {t("Riverside Market")}
                      </Text>
                    </View>
                    <Text style={styles.resultBusCount}>1 bus</Text>
                  </View>
                  <View style={styles.resultBusCard}>
                    <Text style={styles.busIcon}>🚌</Text>
                    <View style={styles.busDetails}>
                      <Text style={styles.fieldValue}>MH12 AB 1234</Text>
                      <Text style={styles.secondaryText}>
                        {t("At City Park")}
                      </Text>
                      <Text style={styles.crowdStatus}>MODERATE · 18/56</Text>
                    </View>
                    <Text style={styles.viewRouteText}>{t("View route →")}</Text>
                  </View>
                </View>
              </View>
            ) : null}

            {currentStep.screen === "tracking" ? (
              <View style={styles.trackingDemo}>
                <View style={styles.backToBuses}>
                  <Text style={styles.editStopsText}>
                    {t("← Back to buses")}
                  </Text>
                </View>
                <View style={styles.routePanel}>
                  <View style={styles.routeHeading}>
                    <View style={styles.resultsCopy}>
                      <Text style={styles.routeName}>{t("Route 12")}</Text>
                      <Text style={styles.secondaryText}>
                        3 stops · 1 active bus running
                      </Text>
                    </View>
                    <View style={styles.liveBadge}>
                      <Text style={styles.liveBadgeText}>
                        {t("LIVE TELEMETRY")}
                      </Text>
                    </View>
                  </View>
                  <Text style={styles.tripLabel}>
                    {t("Your trip: ")} {t("Central Station")} →{" "}
                    {t("Riverside Market")}
                  </Text>
                  <View style={styles.progressPanel}>
                    <Text style={styles.progressTitle}>
                      {t("Route progress")}
                    </Text>
                    <View style={styles.routeTrack}>
                      <View style={styles.trackLine} />
                      <Animated.Text
                        style={[
                          styles.movingBus,
                          {
                            transform: [
                              {
                                translateX: busProgress.interpolate({
                                  inputRange: [0, 1],
                                  outputRange: [0, travelDistance],
                                }),
                              },
                            ],
                          },
                        ]}
                      >
                        🚌
                      </Animated.Text>
                    </View>
                    <View style={styles.stopRow}>
                      <Text style={styles.demoStop}>
                        {t("Central Station")}
                      </Text>
                      <Text style={styles.demoStop}>{t("City Park")}</Text>
                      <Text style={styles.demoStop}>
                        {t("Riverside Market")}
                      </Text>
                    </View>
                  </View>
                  <View style={styles.busStatusCard}>
                    <View style={styles.busStatusHeading}>
                      <Text style={styles.busStatusIcon}>🚌</Text>
                      <View style={styles.busDetails}>
                        <Text style={styles.busStatusEyebrow}>
                          Active Vehicle · DEMO
                        </Text>
                        <Text style={styles.fieldValue}>MH12 AB 1234</Text>
                      </View>
                      <View style={styles.liveGpsBadge}>
                        <Text style={styles.liveGpsText}>{t("Live GPS")}</Text>
                      </View>
                    </View>
                    <View style={styles.arrivalPanel}>
                      <Text style={styles.secondaryText}>
                        {t("Arriving at Riverside Market")}
                      </Text>
                      <Text style={styles.etaValue}>6 min</Text>
                    </View>
                    <View style={styles.liveStatus}>
                      <View style={styles.liveDot} />
                      <Text style={styles.liveStatusText}>
                        {t("Current nearest stop")}: {t("City Park")}
                      </Text>
                    </View>
                  </View>
                </View>
              </View>
            ) : null}
          </Animated.View>

          <View style={styles.instruction}>
            <Text style={styles.instructionTitle}>{t(currentStep.title)}</Text>
            <Text style={styles.instructionText}>
              {t(currentStep.description)}
            </Text>
          </View>
        </View>

        <View style={styles.footer}>
          <View style={styles.dots}>
            {guideSteps.map((item, index) => (
              <View
                key={item.title}
                style={[styles.dot, index === step && styles.dotActive]}
              />
            ))}
          </View>
          <View style={styles.actions}>
            {step > 0 ? (
              <Pressable
                accessibilityRole="button"
                onPress={() => setStep((current) => current - 1)}
                style={styles.backButton}
              >
                <Text style={styles.backText}>{t("Back")}</Text>
              </Pressable>
            ) : null}
            <Pressable
              accessibilityRole="button"
              onPress={() =>
                step === guideSteps.length - 1
                  ? close()
                  : setStep((current) => current + 1)
              }
              style={styles.nextButton}
            >
              <Text style={styles.nextText}>
                {t(step === guideSteps.length - 1 ? "Finish" : "Next")}
              </Text>
            </Pressable>
          </View>
        </View>
      </SafeAreaView>
    </Modal>
  );
}

const styles = StyleSheet.create({
  page: {
    flex: 1,
    backgroundColor: "#f5f8f6",
    paddingHorizontal: 20,
  },
  header: {
    minHeight: 56,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: "#dce6df",
  },
  brand: { color: "#20342f", fontSize: 16, fontWeight: "800" },
  closeButton: {
    width: 38,
    height: 38,
    alignItems: "center",
    justifyContent: "center",
    borderRadius: 19,
    backgroundColor: "#e8f1ec",
  },
  closeText: { color: "#285d4f", fontSize: 26, lineHeight: 30 },
  content: {
    flex: 1,
    width: "100%",
    maxWidth: 620,
    alignSelf: "center",
    justifyContent: "center",
    gap: 18,
    paddingVertical: 24,
  },
  stepHeader: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
  },
  stepCount: {
    color: "#357764",
    fontSize: 11,
    fontWeight: "900",
    letterSpacing: 0.8,
  },
  demoBadge: {
    overflow: "hidden",
    borderRadius: 12,
    backgroundColor: "#fff1dc",
    color: "#955a14",
    paddingHorizontal: 10,
    paddingVertical: 5,
    fontSize: 10,
    fontWeight: "900",
    letterSpacing: 0.5,
  },
  demoCard: {
    gap: 12,
    borderWidth: 1,
    borderColor: "#e6ece7",
    borderRadius: 14,
    backgroundColor: "#fff",
    padding: 14,
  },
  searchDemoCard: { gap: 0, padding: 0 },
  trackingDemoCard: { gap: 12 },
  brandGroup: {
    flexDirection: "row",
    alignItems: "center",
    gap: 9,
  },
  brandMark: {
    width: 34,
    height: 34,
    alignItems: "center",
    justifyContent: "center",
    borderRadius: 9,
    backgroundColor: "#357764",
  },
  brandMarkText: {
    color: "#fff",
    fontFamily: "Georgia",
    fontSize: 21,
    fontStyle: "italic",
    fontWeight: "700",
  },
  stopFields: { paddingBottom: 14 },
  demoStopSelector: { marginTop: 7, paddingHorizontal: 15 },
  toSelector: { marginTop: 0 },
  fieldLabel: {
    color: "#20342f",
    fontSize: 12,
    fontWeight: "800",
    marginTop: 3,
  },
  stopSelectButton: {
    minHeight: 44,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    gap: 8,
    borderColor: "#e8ede8",
    borderWidth: 1,
    borderRadius: 8,
    backgroundColor: "#fff",
    paddingHorizontal: 11,
  },
  highlightedField: {
    borderColor: "#9fbea9",
    backgroundColor: "#f0f7f1",
  },
  stopSelectValue: { flex: 1, color: "#34443d", fontSize: 13 },
  stopSelectChevron: { color: "#357764", fontSize: 19, fontWeight: "700" },
  inlineStopSuggestions: {
    marginTop: 6,
    padding: 8,
    borderColor: "#e8ede8",
    borderWidth: 1,
    borderRadius: 10,
    backgroundColor: "#fbfcfa",
  },
  demoStopSearchInput: {
    minHeight: 46,
    borderColor: "#e1e9e3",
    borderWidth: 1,
    borderRadius: 10,
    backgroundColor: "#fff",
    color: "#34443d",
    fontSize: 14,
    marginBottom: 9,
    paddingHorizontal: 12,
  },
  suggestionHeading: {
    color: "#788780",
    fontSize: 10,
    fontWeight: "800",
    paddingHorizontal: 7,
    paddingTop: 10,
    paddingBottom: 4,
  },
  stopOption: {
    minHeight: 48,
    flexDirection: "row",
    alignItems: "center",
    borderBottomColor: "#e7ece8",
    borderBottomWidth: StyleSheet.hairlineWidth,
    paddingHorizontal: 7,
  },
  highlightedSuggestion: { backgroundColor: "#e8f1ec" },
  stopOptionText: { color: "#34443d", fontSize: 13 },
  swapButton: {
    alignSelf: "center",
    width: 38,
    height: 38,
    alignItems: "center",
    justifyContent: "center",
    marginTop: 7,
    borderColor: "#dce6e2",
    borderWidth: 1,
    borderRadius: 19,
    backgroundColor: "#fff",
  },
  swapButtonText: { color: "#285d4f", fontSize: 20, fontWeight: "800" },
  searchButtonWrap: {
    minHeight: 44,
    alignItems: "center",
    justifyContent: "center",
    marginTop: 12,
    marginHorizontal: 15,
    borderRadius: 9,
    backgroundColor: "#357764",
  },
  demoSearchText: { color: "#fff", fontSize: 14, fontWeight: "800" },
  resultsDemo: { gap: 12 },
  resultsHeader: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    gap: 10,
  },
  resultsCopy: { flex: 1, minWidth: 0 },
  resultsTitle: {
    color: "#20342f",
    fontSize: 20,
    fontWeight: "800",
  },
  editStopsButton: {
    minHeight: 40,
    justifyContent: "center",
    paddingHorizontal: 10,
    borderColor: "#d6e4da",
    borderWidth: 1,
    borderRadius: 9,
    backgroundColor: "#fff",
  },
  editStopsText: { color: "#285d4f", fontSize: 11, fontWeight: "800" },
  resultRouteCard: {
    gap: 8,
    padding: 12,
    borderColor: "#e6ece7",
    borderWidth: 1,
    borderRadius: 11,
    backgroundColor: "#fbfdfb",
  },
  resultRouteHeading: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    gap: 8,
  },
  routeName: { color: "#20342f", fontSize: 15, fontWeight: "800" },
  resultBusCount: {
    color: "#285d4f",
    backgroundColor: "#e8f1ec",
    fontSize: 11,
    fontWeight: "800",
    overflow: "hidden",
    borderRadius: 18,
    paddingHorizontal: 9,
    paddingVertical: 6,
  },
  resultBusCard: {
    minHeight: 58,
    flexDirection: "row",
    alignItems: "center",
    gap: 9,
    paddingHorizontal: 9,
    paddingVertical: 8,
    borderColor: "#e6ece7",
    borderWidth: 1,
    borderRadius: 9,
    backgroundColor: "#fff",
  },
  busIcon: { fontSize: 22 },
  busDetails: { flex: 1, minWidth: 0 },
  fieldValue: { color: "#20342f", fontSize: 11, fontWeight: "800" },
  secondaryText: { marginTop: 4, color: "#788780", fontSize: 10 },
  crowdStatus: {
    alignSelf: "flex-start",
    marginTop: 7,
    borderRadius: 18,
    backgroundColor: "#fff1dc",
    color: "#95622f",
    paddingHorizontal: 8,
    paddingVertical: 5,
    fontSize: 8,
    fontWeight: "800",
  },
  viewRouteText: { color: "#285d4f", fontSize: 9, fontWeight: "800" },
  trackingDemo: { gap: 12 },
  backToBuses: {
    alignSelf: "flex-start",
    minHeight: 38,
    justifyContent: "center",
    paddingHorizontal: 10,
    borderColor: "#d6e4da",
    borderWidth: 1,
    borderRadius: 9,
    backgroundColor: "#fff",
  },
  routePanel: {
    gap: 10,
    borderColor: "#e6ece7",
    borderWidth: 1,
    borderRadius: 14,
    backgroundColor: "#fff",
    padding: 14,
  },
  routeHeading: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    gap: 8,
  },
  liveBadge: {
    borderRadius: 20,
    backgroundColor: "#eaf3ec",
    paddingHorizontal: 8,
    paddingVertical: 5,
  },
  liveBadgeText: {
    color: "#285d4f",
    fontSize: 8,
    fontWeight: "900",
    letterSpacing: 0.5,
  },
  tripLabel: { color: "#20342f", fontSize: 12, fontWeight: "800" },
  progressPanel: {
    backgroundColor: "#f5f8f4",
    borderColor: "#e4eae4",
    borderRadius: 10,
    borderWidth: 1,
    paddingHorizontal: 8,
    paddingVertical: 9,
  },
  progressTitle: {
    color: "#20342f",
    fontSize: 11,
    fontWeight: "800",
    paddingHorizontal: 5,
  },
  routeTrack: {
    height: 42,
    justifyContent: "center",
    marginHorizontal: 4,
  },
  trackLine: {
    position: "absolute",
    right: 4,
    left: 4,
    height: 4,
    borderRadius: 2,
    backgroundColor: "#b9d1c0",
  },
  movingBus: { position: "absolute", left: 0, fontSize: 22 },
  stopRow: {
    flexDirection: "row",
    justifyContent: "space-between",
    gap: 4,
  },
  demoStop: {
    maxWidth: "34%",
    color: "#52645a",
    fontSize: 9,
    fontWeight: "700",
  },
  busStatusCard: {
    borderColor: "#dce8df",
    borderWidth: 1,
    borderRadius: 11,
    backgroundColor: "#f5faf6",
    padding: 12,
  },
  busStatusHeading: { flexDirection: "row", alignItems: "center", gap: 9 },
  busStatusIcon: {
    width: 38,
    height: 38,
    borderRadius: 11,
    backgroundColor: "#e4f0e7",
    fontSize: 21,
    lineHeight: 38,
    textAlign: "center",
  },
  busStatusEyebrow: {
    color: "#788780",
    fontSize: 8,
    fontWeight: "900",
    letterSpacing: 0.5,
  },
  liveGpsBadge: {
    borderRadius: 20,
    backgroundColor: "#eaf3ec",
    paddingHorizontal: 8,
    paddingVertical: 6,
  },
  liveGpsText: {
    color: "#285d4f",
    fontSize: 7,
    fontWeight: "900",
    letterSpacing: 0.35,
  },
  arrivalPanel: {
    marginTop: 11,
    padding: 12,
    borderColor: "#e8eee9",
    borderWidth: 1,
    borderRadius: 9,
    backgroundColor: "#fff",
  },
  etaValue: {
    color: "#285d4f",
    fontSize: 21,
    fontWeight: "900",
    marginTop: 3,
  },
  liveStatus: {
    flexDirection: "row",
    alignItems: "center",
    gap: 7,
    alignSelf: "flex-start",
    marginTop: 4,
    borderRadius: 14,
    backgroundColor: "#e8f5ed",
    paddingHorizontal: 10,
    paddingVertical: 6,
  },
  liveDot: {
    width: 7,
    height: 7,
    borderRadius: 4,
    backgroundColor: "#2c6d4f",
  },
  liveStatusText: { color: "#285d4f", fontSize: 10, fontWeight: "800" },
  instruction: { gap: 5, paddingHorizontal: 2 },
  instructionTitle: { color: "#20342f", fontSize: 19, fontWeight: "800" },
  instructionText: { color: "#61726a", fontSize: 13, lineHeight: 19 },
  footer: {
    minHeight: 68,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: "#dce6df",
  },
  dots: { flexDirection: "row", alignItems: "center", gap: 6 },
  dot: { width: 7, height: 7, borderRadius: 4, backgroundColor: "#cbd8cf" },
  dotActive: { width: 20, backgroundColor: "#357764" },
  actions: { flexDirection: "row", alignItems: "center", gap: 8 },
  backButton: {
    minHeight: 40,
    justifyContent: "center",
    paddingHorizontal: 12,
    borderRadius: 9,
  },
  backText: { color: "#52645a", fontSize: 13, fontWeight: "800" },
  nextButton: {
    minHeight: 40,
    justifyContent: "center",
    paddingHorizontal: 17,
    borderRadius: 9,
    backgroundColor: "#357764",
  },
  nextText: { color: "#fff", fontSize: 13, fontWeight: "800" },
});
