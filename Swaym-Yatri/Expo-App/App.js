import {
  Children,
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import {
  ActivityIndicator,
  Animated,
  BackHandler,
  Modal,
  Platform,
  Pressable as NativePressable,
  Share,
  ScrollView,
  StatusBar,
  StyleSheet,
  Text as NativeText,
  TextInput as NativeTextInput,
  useWindowDimensions,
  useColorScheme,
  View as NativeView,
} from "react-native";
import { SafeAreaProvider, SafeAreaView } from "react-native-safe-area-context";
import AsyncStorage from "@react-native-async-storage/async-storage";
import Constants from "expo-constants";
import { LanguageContext, translateText } from "./localization";
import EverydayPhrasebook from "./components/EverydayPhrasebook";
import HowToUseGuide from "./components/HowToUseGuide";
import TransitMap from "./components/TransitMap";

const CONFIGURED_API_BASE_URL =
  Constants.expoConfig?.extra?.apiBaseUrl ||
  process.env.EXPO_PUBLIC_API_BASE_URL ||
  process.env.API_BASE_URL ||
  "";
const CONFIGURED_MAP_TILE_URL =
  Constants.expoConfig?.extra?.mapTileUrl ||
  process.env.EXPO_PUBLIC_MAP_TILE_URL ||
  process.env.NEXT_PUBLIC_MAP_TILE_URL ||
  "";
const RECENT_SEARCHES_KEY = "@swaym-yatri/recent-searches";
const FEEDBACK_KEY = "@swaym-yatri/feedback";
const ORGANIZATION_KEY = "@swaym-yatri/demo-organization";
const demoOrganizations = [
  "All organizations (demo)",
  "Demo Organization A",
  "Demo Organization B",
];
const ThemeContext = createContext(false);
const GuideControllerContext = createContext(null);

const darkColorTokens = {
  color: {
    "#20342f": "#edf5ee",
    "#34443d": "#dbe7de",
    "#285d4f": "#91c9a5",
    "#357764": "#83c89c",
    "#788780": "#afbeb3",
    "#7b8c91": "#b6c3c6",
    "#73827a": "#bdc9bf",
    "#26755e": "#8ecfa7",
    "#95622f": "#e8b875",
    "#a56a2c": "#e8b875",
    "#ad681e": "#f0bc78",
    "#9a5144": "#f0a296",
    "#b33f35": "#ff9588",
    "#1f6b43": "#9bd8ad",
    "#8c5a18": "#f0c779",
    "#a53024": "#ff9b8f",
    "#8d9992": "#a8b6ac",
    "#64a183": "#91cba8",
  },
  backgroundColor: {
    "#fbfcfa": "#141d18",
    "#f4f8f6": "#141d18",
    "#fff": "#1e2a23",
    "#ffffffd9": "#26342c",
    "#fbfdfb": "#202d26",
    "#f5f8f4": "#1a2720",
    "#f5faf6": "#202d26",
    "#f0f7f1": "#26382d",
    "#e8f1ec": "#2b4034",
    "#eaf3ed": "#293d32",
    "#eaf3ec": "#293d32",
    "#e4f0e7": "#2b4034",
    "#edf4ee": "#293d32",
    "#e1eee5": "#2b4034",
    "#eaf4ed": "#293d32",
    "#eaf2ee": "#202d26",
    "#fff8ef": "#332a1d",
    "#fff0dc": "#49371f",
    "#fff4df": "#49371f",
    "#fdecea": "#442522",
    "#fff7f4": "#382321",
    "#ffffff": "#1e2a23",
  },
  borderColor: {
    "#e7ece8": "#35443a",
    "#e6ece7": "#35443a",
    "#e8ede8": "#35443a",
    "#e1e9e3": "#3b4b40",
    "#dce6e2": "#3b4b40",
    "#e4eae4": "#35443a",
    "#dce8df": "#3b4b40",
    "#e2ebe5": "#3b4b40",
    "#e8eee9": "#35443a",
    "#edf0ed": "#35443a",
    "#f1d8d1": "#62403a",
    "#d6e4da": "#3b4b40",
    "#d7e7dc": "#3b4b40",
    "#9fbea9": "#587763",
  },
};

function themeStyle(style, dark) {
  if (!dark || !style) return style;
  const flattened = StyleSheet.flatten(style) || {};
  const themed = { ...flattened };
  for (const [property, tokens] of Object.entries(darkColorTokens)) {
    const value = themed[property];
    if (typeof value === "string" && tokens[value.toLowerCase()])
      themed[property] = tokens[value.toLowerCase()];
  }
  return themed;
}

function ThemedText({ style, ...props }) {
  const dark = useContext(ThemeContext);
  const language = useContext(LanguageContext);
  const children = Children.map(props.children, (child) =>
    typeof child === "string" ? translateText(child, language) : child,
  );
  return (
    <NativeText {...props} style={themeStyle(style, dark)}>
      {children}
    </NativeText>
  );
}

function ThemedView({ style, targetRef, ...props }) {
  const dark = useContext(ThemeContext);
  return (
    <NativeView
      {...props}
      ref={targetRef}
      style={themeStyle(style, dark)}
    />
  );
}

function ThemedPressable({ style, targetRef, ...props }) {
  const dark = useContext(ThemeContext);
  const language = useContext(LanguageContext);
  const themed =
    typeof style === "function"
      ? (state) => themeStyle(style(state), dark)
      : themeStyle(style, dark);
  return (
    <NativePressable
      {...props}
      ref={targetRef}
      accessibilityLabel={translateText(props.accessibilityLabel, language)}
      accessibilityHint={translateText(props.accessibilityHint, language)}
      style={themed}
    />
  );
}

function ThemedTextInput({ style, ...props }) {
  const dark = useContext(ThemeContext);
  const language = useContext(LanguageContext);
  return (
    <NativeTextInput
      {...props}
      accessibilityLabel={translateText(props.accessibilityLabel, language)}
      placeholder={translateText(props.placeholder, language)}
      style={themeStyle(style, dark)}
    />
  );
}

const Text = ThemedText;
const View = ThemedView;
const Pressable = ThemedPressable;
const TextInput = ThemedTextInput;

function MapDisclosure({ children }) {
  const [isOpen, setIsOpen] = useState(false);

  return (
    <View style={styles.mapDisclosure}>
      <Pressable
        accessibilityRole="button"
        accessibilityState={{ expanded: isOpen }}
        onPress={() => setIsOpen((open) => !open)}
        style={[styles.backButton, styles.mapToggleButton]}
      >
        <Text style={styles.backButtonText}>
          {isOpen ? "Hide map" : "Show map"}
        </Text>
      </Pressable>
      {isOpen ? children : null}
    </View>
  );
}

function isLocalDevelopmentHost(hostname) {
  return (
    hostname === "localhost" ||
    hostname === "127.0.0.1" ||
    hostname === "::1" ||
    /^10(?:\.\d{1,3}){3}$/.test(hostname) ||
    /^192\.168(?:\.\d{1,3}){2}$/.test(hostname) ||
    /^172\.(?:1[6-9]|2\d|3[01])(?:\.\d{1,3}){2}$/.test(hostname)
  );
}

function resolveApiBaseUrl() {
  const configuredUrl = CONFIGURED_API_BASE_URL.trim();
  if (!configuredUrl) {
    throw new Error(
      "Missing API base URL. Set API_BASE_URL in Swaym-Yatri/Expo-App/.env.",
    );
  }

  let url;
  try {
    url = new URL(configuredUrl);
  } catch {
    throw new Error(
      "Invalid API base URL. Set API_BASE_URL to an absolute URL in Swaym-Yatri/Expo-App/.env.",
    );
  }

  if (url.protocol !== "http:" && url.protocol !== "https:") {
    throw new Error("API_BASE_URL must use HTTP or HTTPS.");
  }

  if (
    Platform.OS === "web" &&
    typeof window !== "undefined" &&
    isLocalDevelopmentHost(window.location.hostname) &&
    isLocalDevelopmentHost(url.hostname)
  ) {
    // Keep browser API requests on the page's host so Lax cookies remain same-site.
    url.hostname = window.location.hostname;
  }
  return url.toString().replace(/\/+$/, "");
}

const REFRESH_INTERVAL_MS = 10_000;

async function apiRequest(path, options = {}) {
  const response = await fetch(`${resolveApiBaseUrl()}/api/v1/public/${path}`, {
    ...options,
    credentials: "include",
    headers: { Accept: "application/json", ...options.headers },
  });
  const payload = await response.json().catch(() => ({}));
  if (!response.ok) {
    const detail = payload.detail || Object.values(payload).flat().join(" ");
    throw new Error(detail || `Request failed (${response.status})`);
  }
  return payload;
}

async function fetchMatchingRoutes(query, originStopId, destinationStopId, signal) {
  const params = new URLSearchParams();
  if (query.trim()) params.set("q", query.trim());
  if (originStopId && destinationStopId) {
    params.set("origin_stop_id", originStopId);
    params.set("destination_stop_id", destinationStopId);
  }
  const queryString = params.toString();
  const result = await apiRequest(
    `routes/${queryString ? `?${queryString}` : ""}`,
    { signal },
  );
  return result.routes || [];
}

async function apiPost(path, body, csrfToken) {
  return apiRequest(path, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      "X-CSRFToken": csrfToken,
    },
    body: JSON.stringify(body),
  });
}

function formatUpdated(value) {
  if (!value) return "Update time unavailable";
  return new Date(value).toLocaleTimeString([], {
    hour: "2-digit",
    minute: "2-digit",
  });
}

function getJourneyProgress(
  bus,
  routeStops,
  boardingStopId,
  destinationStopId,
) {
  const boardingStop =
    routeStops.find((stop) => stop.stop_id === boardingStopId) || routeStops[0];
  const destinationStop =
    routeStops.find((stop) => stop.stop_id === destinationStopId) ||
    routeStops[routeStops.length - 1];
  const currentIndex = routeStops.findIndex(
    (stop) => stop.stop_id === bus?.current_stop_id,
  );
  const boardingIndex = routeStops.findIndex(
    (stop) => stop.stop_id === boardingStop?.stop_id,
  );
  const destinationIndex = routeStops.findIndex(
    (stop) => stop.stop_id === destinationStop?.stop_id,
  );

  if (
    currentIndex < 0 ||
    boardingIndex < 0 ||
    destinationIndex < boardingIndex
  ) {
    return {
      state: "unknown",
      label: "Route position unavailable",
      targetStopId: null,
    };
  }
  if (currentIndex > destinationIndex) {
    return {
      state: "passed",
      label: `Passed ${destinationStop.stop_name}`,
      targetStopId: null,
    };
  }
  if (currentIndex === destinationIndex) {
    return {
      state: "arrived",
      label: `Reached ${destinationStop.stop_name}`,
      targetStopId: null,
    };
  }
  if (currentIndex < boardingIndex) {
    return {
      state: "approaching",
      label: `On the way to ${boardingStop.stop_name}`,
      targetStopId: boardingStop.stop_id,
    };
  }
  if (currentIndex === boardingIndex) {
    return {
      state: "at_source",
      label: `At ${boardingStop.stop_name}`,
      targetStopId:
        destinationIndex > boardingIndex ? destinationStop.stop_id : null,
    };
  }
  return {
    state: "departed",
    label: `Departed ${boardingStop.stop_name}`,
    targetStopId: destinationStop.stop_id,
  };
}

function formatArrivalTime(eta) {
  if (eta?.eta_minutes == null) return "";
  const updatedAt = eta.last_updated_at
    ? new Date(eta.last_updated_at).getTime()
    : Date.now();
  if (!Number.isFinite(updatedAt)) return "";
  return new Intl.DateTimeFormat("en-IN", {
    hour: "numeric",
    minute: "2-digit",
  }).format(new Date(updatedAt + eta.eta_minutes * 60_000));
}

function formatEtaDuration(minutes) {
  if (minutes <= 0) return "less than 1 min";
  const totalMinutes = Math.ceil(minutes);
  const hours = Math.floor(totalMinutes / 60);
  const remainingMinutes = totalMinutes % 60;
  return [
    hours ? `${hours} hr${hours === 1 ? "" : "s"}` : "",
    remainingMinutes ? `${remainingMinutes} min` : "",
  ]
    .filter(Boolean)
    .join(" ");
}

function getCrowdStatus(bus) {
  if (bus?.passenger_count == null) return null;
  const passengerCount = Number(bus.passenger_count);
  if (!Number.isFinite(passengerCount)) return null;
  if (passengerCount <= 35) return { label: "LOW", tone: "green" };
  if (passengerCount <= 45) return { label: "MODERATE", tone: "yellow" };
  if (passengerCount <= 56) return { label: "FULL", tone: "orange" };
  return { label: "OVERLOAD", tone: "red" };
}

function PhoneLoginModal({ visible, onClose, onAuthenticated }) {
  const [phoneNumber, setPhoneNumber] = useState("");
  const [code, setCode] = useState("");
  const [step, setStep] = useState("phone");
  const [secondsLeft, setSecondsLeft] = useState(0);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");
  const [error, setError] = useState("");

  useEffect(() => {
    if (!visible || step !== "code" || secondsLeft <= 0) return undefined;
    const timer = setTimeout(
      () => setSecondsLeft((remaining) => remaining - 1),
      1000,
    );
    return () => clearTimeout(timer);
  }, [secondsLeft, step, visible]);

  const sendCode = async () => {
    setBusy(true);
    setError("");
    setMessage("");
    try {
      const { csrf_token: csrfToken } = await apiRequest("auth/csrf/");
      const result = await apiPost(
        "auth/otp/request/",
        { phone_number: phoneNumber.trim() },
        csrfToken,
      );
      setCode("");
      setStep("code");
      setSecondsLeft(result.expires_in);
      setMessage("Your one-minute code was printed to the backend terminal.");
    } catch (requestError) {
      setError(requestError.message);
    } finally {
      setBusy(false);
    }
  };

  const verifyCode = async () => {
    setBusy(true);
    setError("");
    try {
      const { csrf_token: csrfToken } = await apiRequest("auth/csrf/");
      await apiPost(
        "auth/otp/verify/",
        { phone_number: phoneNumber.trim(), code },
        csrfToken,
      );
      onAuthenticated();
    } catch (requestError) {
      setError(requestError.message);
    } finally {
      setBusy(false);
    }
  };

  const reset = () => {
    setPhoneNumber("");
    setCode("");
    setStep("phone");
    setSecondsLeft(0);
    setMessage("");
    setError("");
    onClose();
  };

  return (
    <Modal
      animationType="slide"
      onRequestClose={reset}
      transparent
      visible={visible}
    >
      <View style={styles.loginModalBackdrop}>
        <View style={styles.loginModalCard}>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="Close sign in"
            onPress={reset}
            style={styles.loginModalClose}
          >
            <Text style={styles.loginModalCloseText}>×</Text>
          </Pressable>
          <Text style={styles.loginModalEyebrow}>SWAYM YATRI</Text>
          <Text style={styles.loginModalTitle}>
            {step === "phone" ? "Sign in with your phone" : "Enter your code"}
          </Text>
          <Text style={styles.loginModalCopy}>
            {step === "phone"
              ? "Enter your number in international format, including + and country code."
              : `Code expires in ${secondsLeft}s.`}
          </Text>

          {step === "phone" ? (
            <>
              <Text style={styles.loginInputLabel}>Phone number</Text>
              <TextInput
                autoComplete="tel"
                autoFocus
                keyboardType="phone-pad"
                onChangeText={setPhoneNumber}
                placeholder="+919876543210"
                placeholderTextColor="#7b8c91"
                style={styles.loginInput}
                value={phoneNumber}
              />
              <Button disabled={busy || !phoneNumber.trim()} onPress={sendCode}>
                {busy ? "Sending code…" : "Send one-time code"}
              </Button>
            </>
          ) : (
            <>
              <Text style={styles.loginInputLabel}>6-digit code</Text>
              <TextInput
                autoComplete="one-time-code"
                autoFocus
                editable={secondsLeft > 0}
                keyboardType="number-pad"
                maxLength={6}
                onChangeText={(value) => setCode(value.replace(/\D/g, ""))}
                placeholder="000000"
                placeholderTextColor="#7b8c91"
                style={styles.loginInput}
                value={code}
              />
              <Button
                disabled={busy || secondsLeft === 0 || code.length !== 6}
                onPress={verifyCode}
              >
                {busy ? "Verifying…" : "Verify and continue"}
              </Button>
              <Button
                disabled={busy || secondsLeft > 0}
                onPress={sendCode}
                secondary
              >
                {secondsLeft > 0
                  ? `Request another code in ${secondsLeft}s`
                  : "Send a new code"}
              </Button>
              <Pressable
                disabled={busy}
                onPress={() => {
                  setStep("phone");
                  setCode("");
                  setMessage("");
                  setError("");
                }}
                style={styles.loginChangePhone}
              >
                <Text style={styles.loginChangePhoneText}>
                  Change phone number
                </Text>
              </Pressable>
            </>
          )}

          {message ? (
            <Text accessibilityRole="status" style={styles.successText}>
              {message}
            </Text>
          ) : null}
          {error ? (
            <Text accessibilityRole="alert" style={styles.errorText}>
              {error}
            </Text>
          ) : null}
          <Text style={styles.loginDevNote}>
            Development sign-in only. No SMS is sent; codes appear in the
            backend terminal.
          </Text>
        </View>
      </View>
    </Modal>
  );
}

function Button({
  children,
  onPress,
  secondary = false,
  disabled = false,
  targetRef,
}) {
  return (
    <Pressable
      accessibilityRole="button"
      disabled={disabled}
      onPress={onPress}
      targetRef={targetRef}
      style={({ pressed }) => [
        styles.button,
        secondary && styles.buttonSecondary,
        disabled && styles.buttonDisabled,
        pressed && !disabled && styles.buttonPressed,
      ]}
    >
      <Text
        style={[styles.buttonText, secondary && styles.buttonSecondaryText]}
      >
        {children}
      </Text>
    </Pressable>
  );
}

function StopSelector({
  label,
  stops,
  value,
  onChange,
  loading,
  onRetry,
  containerStyle,
  targetRef,
}) {
  const [visible, setVisible] = useState(false);
  const [stopSearch, setStopSearch] = useState("");
  const stopSearchInputRef = useRef(null);
  const selectedStop = stops.find((stop) => stop.stop_id === value);
  const sortedStops = [...stops].sort((left, right) =>
    left.stop_name.localeCompare(right.stop_name, undefined, {
      sensitivity: "base",
    }),
  );
  const matchingStops = sortedStops.filter((stop) =>
    stop.stop_name
      .toLocaleLowerCase()
      .includes(stopSearch.trim().toLocaleLowerCase()),
  );
  useEffect(() => {
    if (!visible) return undefined;
    const focusTimer = setTimeout(
      () => stopSearchInputRef.current?.focus(),
      180,
    );
    return () => clearTimeout(focusTimer);
  }, [visible]);
  const openSelector = () => {
    if (stops.length) {
      setStopSearch("");
      setVisible(true);
    } else onRetry();
  };

  return (
    <View style={[styles.stopSelector, containerStyle]}>
      <Text style={styles.fieldLabel}>{label}</Text>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={`${label}: ${selectedStop?.stop_name || "Any stop"}. Tap to choose.`}
        disabled={loading && !stops.length}
        onPress={openSelector}
        targetRef={targetRef}
        style={styles.stopSelectButton}
      >
        <Text numberOfLines={1} style={styles.stopSelectValue}>
          {loading && !stops.length
            ? "Loading stops…"
            : selectedStop?.stop_name || "Any stop"}
        </Text>
        <Text style={styles.stopSelectChevron}>
          {stops.length ? "⌄" : loading ? "…" : "↻"}
        </Text>
      </Pressable>
      {!stops.length && !loading && (
        <Text style={styles.stopUnavailable}>
          Stops unavailable · tap to retry
        </Text>
      )}
      <Modal
        animationType="slide"
        onRequestClose={() => setVisible(false)}
        transparent
        visible={visible}
      >
        <View style={styles.modalBackdrop}>
          <Pressable
            accessibilityLabel="Close stop selection"
            onPress={() => setVisible(false)}
            style={styles.modalDismiss}
          />
          <View style={styles.stopPicker}>
            <View style={styles.stopPickerHeading}>
              <View>
                <Text style={styles.stopPickerTitle}>
                  Choose {label.toLowerCase()} stop
                </Text>
                <Text style={styles.stopPickerCaption}>
                  Select a stop for your journey
                </Text>
              </View>
              <Pressable
                accessibilityRole="button"
                onPress={() => setVisible(false)}
                style={styles.modalClose}
              >
                <Text style={styles.modalCloseText}>×</Text>
              </Pressable>
            </View>
            <TextInput
              accessibilityLabel="Search stops by name"
              autoCapitalize="words"
              autoFocus
              onChangeText={setStopSearch}
              placeholder="Type a stop name"
              placeholderTextColor="#7b8c91"
              returnKeyType="search"
              ref={stopSearchInputRef}
              style={styles.stopSearchInput}
              value={stopSearch}
            />
            <ScrollView keyboardShouldPersistTaps="handled">
              {[{ stop_id: "", stop_name: "Any stop" }, ...matchingStops].map(
                (stop) => (
                  <Pressable
                    accessibilityRole="button"
                    accessibilityState={{ selected: stop.stop_id === value }}
                    key={stop.stop_id}
                    onPress={() => {
                      onChange(stop.stop_id);
                      setVisible(false);
                    }}
                    style={[
                      styles.stopOption,
                      stop.stop_id === value && styles.stopOptionSelected,
                    ]}
                  >
                    <Text
                      style={[
                        styles.stopOptionText,
                        stop.stop_id === value && styles.stopOptionTextSelected,
                      ]}
                    >
                      {stop.stop_name}
                    </Text>
                    {stop.stop_id === value && (
                      <Text style={styles.stopOptionCheck}>✓</Text>
                    )}
                  </Pressable>
                ),
              )}
              {matchingStops.length === 0 && stopSearch.trim() ? (
                <Text style={styles.stopSearchEmpty}>
                  No stops match “{stopSearch.trim()}”.
                </Text>
              ) : null}
            </ScrollView>
          </View>
        </View>
      </Modal>
    </View>
  );
}

function RouteProgress({
  stops,
  bus,
  sourceStopId,
  destinationStopId,
  boardingStopId,
  currentStopSequence,
  stopEtas = {},
  onSelectStop,
}) {
  const firstStopId = sourceStopId || stops[0]?.stop_id;
  const lastStopId = destinationStopId || stops[stops.length - 1]?.stop_id;
  const sourceDistance = Number(
    stops.find((stop) => stop.stop_id === sourceStopId)?.distance_km ??
      stops[0]?.distance_km ??
      0,
  );

  return (
    <View style={styles.progressPanel}>
      <View style={styles.progressHeading}>
        <Text style={styles.progressTitle}>Estimated stop arrivals</Text>
        <Text style={styles.progressSubtitle}>
          Tap a stop to board · times are estimates
        </Text>
      </View>
      {stops.map((stop, index) => {
        const isCurrentStop = stop.stop_id === bus?.current_stop_id;
        const stopEta = stopEtas[stop.stop_id];
        const arrivalLabel = !bus
          ? ""
          : isCurrentStop
            ? "Bus here now"
            : currentStopSequence != null && stop.sequence < currentStopSequence
              ? "Passed"
              : stopEta?.eta_minutes != null
                ? `ETA ${stopEta.arrival_time || "unavailable"}`
                : stopEta?.error
                  ? "ETA unavailable"
                  : stopEta
                    ? "ETA unavailable"
                    : "Calculating ETA";
        const isSource = stop.stop_id === firstStopId;
        const isDestination = stop.stop_id === lastStopId;
        const isBoardingStop = stop.stop_id === boardingStopId;
        const distanceFromSource = Number(stop.distance_km) - sourceDistance;
        const distanceLabel =
          distanceFromSource < 0
            ? `${Math.abs(distanceFromSource).toFixed(1)} km before source`
            : `${distanceFromSource.toFixed(1)} km from source`;
        const endpointLabel = isSource ? "START" : isDestination ? "END" : "";
        return (
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={`${stop.stop_name}, ${endpointLabel || `stop ${stop.sequence || index + 1}`}${isCurrentStop ? ", bus here" : ""}${isBoardingStop ? ", selected boarding stop" : ", select as boarding stop"}`}
            accessibilityState={{ selected: isBoardingStop }}
            key={stop.stop_id}
            onPress={() => onSelectStop(stop.stop_id)}
            style={[
              styles.progressStop,
              isBoardingStop && styles.progressStopSelected,
            ]}
          >
            <View style={styles.progressStep}>
              <Text style={styles.progressStepText}>
                {String(stop.sequence).padStart(2, "0")}
              </Text>
            </View>
            <View style={styles.progressRail}>
              {index > 0 ? <View style={styles.progressConnectorTop} /> : null}
              {index < stops.length - 1 ? (
                <View style={styles.progressConnectorBottom} />
              ) : null}
              <View
                style={[
                  styles.progressDot,
                  isSource && styles.progressDotSource,
                  isCurrentStop && styles.progressDotCurrent,
                ]}
              />
              {isCurrentStop ? (
                <Text style={styles.progressBus}>🚌</Text>
              ) : null}
            </View>
            <View style={styles.progressCopy}>
              <Text numberOfLines={1} style={styles.progressName}>
                {stop.stop_name}
              </Text>
              <Text style={styles.progressDistance}>
                {distanceLabel}
                {isCurrentStop ? " · Bus here" : ""}
              </Text>
              {arrivalLabel ? (
                <Text style={styles.progressArrival}>{arrivalLabel}</Text>
              ) : null}
            </View>
            <Text style={styles.progressStatus}>
              {isBoardingStop ? "BOARDING" : endpointLabel}
            </Text>
          </Pressable>
        );
      })}
    </View>
  );
}

function AppContent() {
  const guideController = useContext(GuideControllerContext);
  const { guideState, setGuideState } = guideController;
  const guideActive = guideState.isGuideActive;
  const guideStep = guideState.currentStep;
  const guideCompleted = guideState.isGuideComplete;
  const setGuideActive = (isGuideActive) =>
    setGuideState((current) => ({
      ...current,
      isGuideActive,
      isNavigating: isGuideActive ? current.isNavigating : false,
    }));
  const setGuideStep = (currentStep) =>
    setGuideState((current) => ({
      ...current,
      currentStep,
      currentRoute: screen,
      isNavigating: current.isGuideActive,
    }));
  const setGuideCompleted = (isGuideComplete) =>
    setGuideState((current) => ({ ...current, isGuideComplete }));
  const markGuideTargetReady = useCallback(
    () => setGuideState((current) => ({ ...current, isNavigating: false })),
    [setGuideState],
  );
  const { width: windowWidth } = useWindowDimensions();
  const systemColorScheme = useColorScheme();
  const contentRef = useRef(null);
  const appRootRef = useRef(null);
  const fromStopTargetRef = useRef(null);
  const toStopTargetRef = useRef(null);
  const findBusesTargetRef = useRef(null);
  const resultsTargetRef = useRef(null);
  const resultsFallbackTargetRef = useRef(null);
  const activeRouteTargetRef = useRef(null);
  const routeProgressTargetRef = useRef(null);
  const drawerWidth = Math.min(windowWidth * 0.84, 340);
  const [drawerOffset] = useState(() => new Animated.Value(-drawerWidth));
  const [routes, setRoutes] = useState([]);
  const [stops, setStops] = useState([]);
  const [query, setQuery] = useState("");
  const [originStopId, setOriginStopId] = useState("");
  const [destinationStopId, setDestinationStopId] = useState("");
  const [selectedRoute, setSelectedRoute] = useState(null);
  const [routeDetail, setRouteDetail] = useState(null);
  const [selectedStopId, setSelectedStopId] = useState("");
  const [buses, setBuses] = useState([]);
  const [selectedBusId, setSelectedBusId] = useState("");
  const [busesLoaded, setBusesLoaded] = useState(false);
  const [etas, setEtas] = useState({});
  const [stopEtas, setStopEtas] = useState({});
  const [loadingRoutes, setLoadingRoutes] = useState(true);
  const [loadingStops, setLoadingStops] = useState(true);
  const [loadingRoute, setLoadingRoute] = useState(false);
  const [apiError, setApiError] = useState("");
  const [lastRefresh, setLastRefresh] = useState(null);
  const [loginVisible, setLoginVisible] = useState(false);
  const [authenticated, setAuthenticated] = useState(false);
  const [screen, setScreenState] = useState("search");
  const [searchResults, setSearchResults] = useState([]);
  const [loadingSearch, setLoadingSearch] = useState(false);
  const [recentSearches, setRecentSearches] = useState([]);
  const [recentSearchError, setRecentSearchError] = useState("");
  const [activeTool, setActiveTool] = useState("");
  const [drawerVisible, setDrawerVisible] = useState(false);
  const [activeBottomTab, setActiveBottomTab] = useState("tracker");
  const [theme, setTheme] = useState("system");
  const [language, setLanguage] = useState("English");
  const [organization, setOrganization] = useState(demoOrganizations[0]);
  const [organizationError, setOrganizationError] = useState("");
  const [feedbackText, setFeedbackText] = useState("");
  const [feedbackSent, setFeedbackSent] = useState(false);
  const [feedbackKind, setFeedbackKind] = useState("Feedback");
  const searchRequestRef = useRef(0);
  const searchAbortRef = useRef(null);
  const searchResultsRef = useRef(searchResults);
  const searchCriteriaRef = useRef(null);
  searchResultsRef.current = searchResults;
  const setScreen = (nextScreen) => {
    const resolvedScreen =
      typeof nextScreen === "function" ? nextScreen(screen) : nextScreen;
    if (resolvedScreen === screen) return;
    setScreenState(resolvedScreen);
    setGuideState((current) => ({
      ...current,
      currentRoute: resolvedScreen,
      currentStep: current.isGuideActive
        ? resolvedScreen === "search"
          ? current.currentStep < 2
            ? current.currentStep
            : 0
          : { results: 2, route: 3 }[resolvedScreen] ??
            current.currentStep
        : current.currentStep,
      isNavigating: current.isGuideActive,
    }));
  };
  const isDarkTheme =
    theme === "dark" || (theme === "system" && systemColorScheme === "dark");

  const openGuide = () => {
    setGuideState((current) => ({
      ...current,
      isGuideActive: true,
      isGuideComplete: false,
      currentStep: { search: 0, results: 2, route: 3 }[screen] ?? 0,
      currentRoute: screen,
      isNavigating: true,
    }));
  };

  useEffect(() => {
    let active = true;
    AsyncStorage.getItem(RECENT_SEARCHES_KEY)
      .then((saved) => {
        if (active && saved) {
          const parsed = JSON.parse(saved);
          setRecentSearches(Array.isArray(parsed) ? parsed : []);
        }
      })
      .catch((error) => {
        if (active)
          setRecentSearchError(
            `Recent searches could not be loaded: ${error.message}`,
          );
      });
    return () => {
      active = false;
    };
  }, []);

  useEffect(() => {
    let active = true;
    Promise.all([
      AsyncStorage.getItem("@swaym-yatri/theme"),
      AsyncStorage.getItem("@swaym-yatri/language"),
      AsyncStorage.getItem(ORGANIZATION_KEY),
    ])
      .then(([savedTheme, savedLanguage, savedOrganization]) => {
        if (!active) return;
        if (["system", "light", "dark"].includes(savedTheme))
          setTheme(savedTheme);
        else if (savedTheme === "forest") setTheme("system");
        if (["English", "Hindi", "Marathi"].includes(savedLanguage))
          setLanguage(savedLanguage);
        if (demoOrganizations.includes(savedOrganization))
          setOrganization(savedOrganization);
      })
      .catch((error) => {
        if (active)
          setOrganizationError(
            `Settings could not be loaded: ${error.message}`,
          );
      });
    return () => {
      active = false;
    };
  }, []);

  useEffect(() => {
    if (screen === "results") return undefined;
    searchRequestRef.current += 1;
    searchAbortRef.current?.abort();
    searchAbortRef.current = null;
    return undefined;
  }, [screen]);

  useEffect(
    () => () => {
      searchRequestRef.current += 1;
      searchAbortRef.current?.abort();
      searchAbortRef.current = null;
    },
    [],
  );

  useEffect(() => {
    if (!drawerVisible) return undefined;
    drawerOffset.setValue(-drawerWidth);
    const animation = Animated.timing(drawerOffset, {
      toValue: 0,
      duration: 230,
      useNativeDriver: true,
    });
    animation.start();
    return () => animation.stop();
  }, [drawerVisible, drawerOffset, drawerWidth]);

  useEffect(() => {
    if (Platform.OS !== "android") return undefined;
    const subscription = BackHandler.addEventListener(
      "hardwareBackPress",
      () => {
        if (screen === "route") {
          setScreen("results");
          return true;
        }
        if (screen === "results") {
          setScreen("search");
          return true;
        }
        return false;
      },
    );
    return () => subscription.remove();
  }, [screen]);

  const loadRoutes = useCallback(
    async (search = "", originId = "", destinationId = "") => {
      setLoadingRoutes(true);
      setApiError("");
      try {
        const matchingRoutes = await fetchMatchingRoutes(
          search,
          originId,
          destinationId,
        );
        setRoutes(matchingRoutes);
        return matchingRoutes;
      } catch (error) {
        setApiError(error.message);
      } finally {
        setLoadingRoutes(false);
      }
    },
    [],
  );

  const loadStops = useCallback(async () => {
    setLoadingStops(true);
    try {
      const result = await apiRequest("stops/");
      setStops(result.stops);
    } catch (error) {
      setApiError(`Could not load stops: ${error.message}`);
    } finally {
      setLoadingStops(false);
    }
  }, []);

  useEffect(() => {
    // Initial network loading is intentionally triggered by the mount effect.
    // eslint-disable-next-line react-hooks/set-state-in-effect
    loadRoutes();
    loadStops();
    apiRequest("auth/session/")
      .then((res) => setAuthenticated(Boolean(res?.authenticated)))
      .catch(() => {});
  }, [loadRoutes, loadStops]);

  const selectRoute = async (route) => {
    setSelectedRoute(null);
    setRouteDetail(null);
    setBuses([]);
    setBusesLoaded(false);
    setEtas({});
    setLoadingRoute(true);
    setApiError("");
    try {
      const detail = await apiRequest(
        `routes/${encodeURIComponent(route.route_id)}/`,
      );
      setSelectedRoute(route);
      setRouteDetail(detail);
      const sourceOnRoute = detail.route_stops.some(
        (stop) => stop.stop_id === originStopId,
      );
      setSelectedStopId(
        sourceOnRoute ? originStopId : detail.route_stops[0]?.stop_id || "",
      );
      return true;
    } catch (error) {
      setApiError(error.message);
      return false;
    } finally {
      setLoadingRoute(false);
    }
  };

  useEffect(() => {
    if (!selectedRoute) return undefined;
    let active = true;
    const refresh = async () => {
      try {
        const params = new URLSearchParams({
          route_id: selectedRoute.route_id,
        });
        if (destinationStopId)
          params.set("destination_stop_id", destinationStopId);
        const result = await apiRequest(`buses/live/?${params}`);
        if (!active) return;
        setBuses(result.buses);
        setSelectedBusId((currentId) =>
          result.buses.some((bus) => bus.bus_id === currentId)
            ? currentId
            : result.buses[0]?.bus_id || "",
        );
        setBusesLoaded(true);
        setLastRefresh(new Date());
        setApiError("");
      } catch (error) {
        if (active) setApiError(error.message);
      }
    };
    refresh();
    const timer = setInterval(refresh, REFRESH_INTERVAL_MS);
    return () => {
      active = false;
      clearInterval(timer);
    };
  }, [selectedRoute, destinationStopId]);

  useEffect(() => {
    if (!selectedStopId || buses.length === 0 || !routeDetail) {
      // Clear stale ETA data whenever the selected trip no longer has a stop.
      // eslint-disable-next-line react-hooks/set-state-in-effect
      setEtas({});
      return undefined;
    }
    let active = true;
    Promise.all(
      buses.map(async (bus) => {
        const journey = getJourneyProgress(
          bus,
          routeDetail.route_stops,
          selectedStopId,
          destinationStopId,
        );
        if (!journey.targetStopId) {
          return [bus.bus_id, { ...journey, eta_minutes: null }];
        }
        try {
          const eta = await apiRequest(
            `buses/${encodeURIComponent(bus.bus_id)}/eta/?stop_id=${encodeURIComponent(journey.targetStopId)}`,
          );
          return [bus.bus_id, { ...eta, target_stop_id: journey.targetStopId }];
        } catch (error) {
          return [
            bus.bus_id,
            { error: error.message, target_stop_id: journey.targetStopId },
          ];
        }
      }),
    ).then((results) => {
      if (active) setEtas(Object.fromEntries(results));
    });
    return () => {
      active = false;
    };
  }, [buses, selectedStopId, routeDetail, destinationStopId]);

  const selectedBus = buses.find((bus) => bus.bus_id === selectedBusId) || null;
  const selectedBusEta = selectedBus ? etas[selectedBus.bus_id] : null;
  const selectedJourney = getJourneyProgress(
    selectedBus,
    routeDetail?.route_stops || [],
    selectedStopId,
    destinationStopId,
  );
  const arrivalTime = formatArrivalTime(selectedBusEta);
  const etaTargetStop = routeDetail?.route_stops?.find(
    (stop) => stop.stop_id === selectedBusEta?.target_stop_id,
  );
  const arrivalDetail =
    selectedBusEta?.eta_minutes != null && etaTargetStop
      ? `About ${formatEtaDuration(selectedBusEta.eta_minutes)} to ${etaTargetStop.stop_name}`
      : "";
  const arrivalLabel =
    arrivalTime ||
    (selectedJourney.state === "arrived"
      ? "Arrived at destination"
      : selectedJourney.state === "passed"
        ? "Destination passed"
        : selectedJourney.state === "at_source"
          ? "At your boarding stop"
          : "Awaiting live ETA");
  const boardingStop =
    routeDetail?.route_stops?.find((stop) => stop.stop_id === selectedStopId) ||
    routeDetail?.route_stops?.[0];
  const targetEndStop =
    routeDetail?.route_stops?.find(
      (stop) => stop.stop_id === destinationStopId,
    ) || routeDetail?.route_stops?.[routeDetail?.route_stops?.length - 1];
  const segmentDistanceKm =
    boardingStop && targetEndStop
      ? Math.max(
          0,
          Number(targetEndStop.distance_km) - Number(boardingStop.distance_km),
        )
      : null;
  const segmentFare =
    boardingStop && targetEndStop
      ? routeDetail?.fares?.find(
          (item) =>
            item.from_stop_id === boardingStop.stop_id &&
            item.to_stop_id === targetEndStop.stop_id,
        ) || null
      : null;
  const adminDiscountPct = Number(
    routeDetail?.fare_rule?.discount_percentage || 0,
  );
  const activeRoutesPreview = routes.filter(
    (item) => item.active_bus_count > 0,
  );
  const guideTargetRef =
    screen === "route"
      ? routeProgressTargetRef
      : screen === "results"
        ? searchResults.length
          ? resultsTargetRef
          : resultsFallbackTargetRef
        : guideStep === 0
          ? fromStopTargetRef
          : guideStep === 1
            ? toStopTargetRef
            : guideStep === 2 && activeRoutesPreview.length
              ? activeRouteTargetRef
              : findBusesTargetRef;
  const guideTitle =
    screen === "route"
      ? "Follow your trip"
      : screen === "results"
        ? "Find the right bus"
        : ["Choose your stops", "Choose your destination", "Find buses"][
            guideStep
          ];
  const guideDescription =
    screen === "route"
      ? "Follow the real route stops here. Select your boarding stop and check arrival estimates."
      : screen === "results" && searchResults.length
        ? "Tap a bus card to open its live route details."
        : screen === "results"
          ? "Review matching routes here. When buses are available, tap a bus card to see its live route."
          : guideStep === 0
            ? "Choose your starting stop. You can also search all routes without selecting stops."
            : guideStep === 1
              ? "Choose your destination stop, then continue to live bus results."
              : activeRoutesPreview.length
                ? "Find buses or open an active route to see live stops, locations, arrivals, and fares."
                : "Tap Find buses to load matching routes and live bus information.";
  const guideTargetKey = `${screen}-${guideStep}-${searchResults.length}-${activeRoutesPreview.length}`;
  const guideCanAdvance =
    !(screen === "results" && guideStep === 2) ||
    (!loadingSearch && searchResults.length > 0);

  const changeGuideStep = async (nextStep) => {
    if (nextStep === 2 && screen === "search") {
      if (Boolean(originStopId) !== Boolean(destinationStopId)) {
        setApiError("Choose both a source and destination, or clear both.");
        return;
      }
      setGuideState((current) => ({
        ...current,
        currentStep: 2,
        currentRoute: "results",
        isNavigating: true,
      }));
      await runSearch({ query, originStopId, destinationStopId });
      return;
    }

    if (nextStep === 3 && screen === "results") {
      const result = searchResults.find((item) => item.buses.length) ||
        searchResults[0];
      if (!result) {
        setApiError("No matching route is available to continue the guide.");
        return;
      }
      setGuideState((current) => ({
        ...current,
        currentStep: 3,
        currentRoute: "route",
        isNavigating: true,
      }));
      if (result.buses.length) {
        const selected = await selectBus(result.route, result.buses[0]);
        if (!selected) {
          setGuideState((current) => ({
            ...current,
            currentStep: 2,
            currentRoute: "results",
            isNavigating: false,
          }));
        }
      } else if (await selectRoute(result.route)) {
        setScreen("route");
      } else {
        setGuideState((current) => ({
          ...current,
          currentStep: 2,
          currentRoute: "results",
          isNavigating: false,
        }));
      }
      return;
    }

    setGuideStep(nextStep);
    if (nextStep === 0 && screen !== "search") {
      setScreen("search");
    } else if (nextStep === 2 && screen === "route") {
      setScreen("results");
    } else if (nextStep === 1 && screen !== "search") {
      setScreen("search");
    }
    if (screen === "results") {
      contentRef.current?.scrollToEnd({ animated: true });
    } else {
      contentRef.current?.scrollTo({ y: 0, animated: true });
    }
  };

  useEffect(() => {
    if (!guideActive) return;
    if (screen === "route") {
      contentRef.current?.scrollTo({ y: 0, animated: true });
    } else if (screen === "results") {
      contentRef.current?.scrollToEnd({ animated: true });
    } else {
      contentRef.current?.scrollTo({ y: 0, animated: true });
    }
  }, [guideActive, screen, searchResults.length]);
  const totalActiveNetworkBuses = routes.reduce(
    (sum, item) => sum + (item.active_bus_count || 0),
    0,
  );
  const originIndex =
    routeDetail?.route_stops.findIndex(
      (stop) => stop.stop_id === originStopId,
    ) ?? -1;
  const destinationIndex =
    routeDetail?.route_stops.findIndex(
      (stop) => stop.stop_id === destinationStopId,
    ) ?? -1;
  const routeStartIndex = originIndex >= 0 ? originIndex : 0;
  const routeEndIndex =
    destinationIndex >= 0
      ? destinationIndex
      : (routeDetail?.route_stops?.length || 0) - 1;
  const currentStopIndex =
    routeDetail?.route_stops?.findIndex(
      (stop) => stop.stop_id === selectedBus?.current_stop_id,
    ) ?? -1;
  const visibleStartIndex =
    currentStopIndex >= 0 && currentStopIndex < routeStartIndex
      ? currentStopIndex
      : routeStartIndex;
  const visibleStops =
    routeEndIndex >= visibleStartIndex
      ? routeDetail?.route_stops?.slice(visibleStartIndex, routeEndIndex + 1) ||
        []
      : [];
  const currentStopSequence =
    routeDetail?.route_stops?.find(
      (stop) => stop.stop_id === selectedBus?.current_stop_id,
    )?.sequence ?? null;
  const resultMapBuses = useMemo(
    () => searchResults.flatMap((item) => item.buses || []),
    [searchResults],
  );
  const resultMapStops = useMemo(
    () => [
      ...new Map(
        searchResults
          .flatMap((item) => item.route.stops || item.route.route_stops || [])
          .map((stop) => [stop.stop_id, stop]),
      ).values(),
    ],
    [searchResults],
  );
  const selectedMapBuses = useMemo(
    () => (selectedBus ? [selectedBus] : buses),
    [buses, selectedBus],
  );
  const selectedCrowdStatus = getCrowdStatus(selectedBus);

  useEffect(() => {
    if (!selectedBus || !routeDetail?.route_stops?.length) {
      // Clear the old stop estimates when there is no selected bus to query.
      // eslint-disable-next-line react-hooks/set-state-in-effect
      setStopEtas({});
      return undefined;
    }

    const routeStops = routeDetail.route_stops;
    const currentStopIndex = routeStops.findIndex(
      (stop) => stop.stop_id === selectedBus.current_stop_id,
    );
    const segmentStops = routeStops.slice(visibleStartIndex, routeEndIndex + 1);
    if (currentStopIndex < 0) {
      setStopEtas(
        Object.fromEntries(
          segmentStops.map((stop) => [
            stop.stop_id,
            { error: "Bus position unavailable" },
          ]),
        ),
      );
      return undefined;
    }

    const upcomingStops = segmentStops.filter(
      (stop) =>
        routeStops.findIndex(
          (routeStop) => routeStop.stop_id === stop.stop_id,
        ) > currentStopIndex,
    );
    if (!upcomingStops.length) {
      setStopEtas({});
      return undefined;
    }

    let active = true;
    setStopEtas({});
    Promise.all(
      upcomingStops.map(async (stop) => {
        try {
          const eta = await apiRequest(
            `buses/${encodeURIComponent(selectedBus.bus_id)}/eta/?stop_id=${encodeURIComponent(stop.stop_id)}`,
          );
          return [
            stop.stop_id,
            { ...eta, arrival_time: formatArrivalTime(eta) },
          ];
        } catch (error) {
          return [stop.stop_id, { error: error.message }];
        }
      }),
    ).then((entries) => {
      if (active) setStopEtas(Object.fromEntries(entries));
    });
    return () => {
      active = false;
    };
  }, [selectedBus, routeDetail?.route_stops, visibleStartIndex, routeEndIndex]);

  const saveRecentSearch = async (search) => {
    const searchId = JSON.stringify([
      search.query.trim().toLocaleLowerCase(),
      search.originStopId,
      search.destinationStopId,
    ]);
    const entry = { ...search, searchId };
    const next = [
      entry,
      ...recentSearches.filter((item) => item.searchId !== searchId),
    ];
    setRecentSearches(next);
    try {
      await AsyncStorage.setItem(RECENT_SEARCHES_KEY, JSON.stringify(next));
      setRecentSearchError("");
    } catch (error) {
      setRecentSearchError(
        `Recent searches could not be saved: ${error.message}`,
      );
    }
  };

  const deleteRecentSearch = async (searchId) => {
    const next = recentSearches.filter((item) => item.searchId !== searchId);
    setRecentSearches(next);
    try {
      await AsyncStorage.setItem(RECENT_SEARCHES_KEY, JSON.stringify(next));
      setRecentSearchError("");
    } catch (error) {
      setRecentSearchError(
        `Recent search could not be deleted: ${error.message}`,
      );
    }
  };

  const runSearch = async (search) => {
    if (Boolean(search.originStopId) !== Boolean(search.destinationStopId)) {
      setApiError("Choose both a source and destination, or clear both.");
      return;
    }
    searchAbortRef.current?.abort();
    const controller = new AbortController();
    const requestId = searchRequestRef.current + 1;
    searchRequestRef.current = requestId;
    searchAbortRef.current = controller;
    searchCriteriaRef.current = {
      query: search.query || "",
      originStopId: search.originStopId || "",
      destinationStopId: search.destinationStopId || "",
      routeId: "",
    };
    setQuery(search.query);
    setOriginStopId(search.originStopId);
    setDestinationStopId(search.destinationStopId);
    setScreen("results");
    setSelectedRoute(null);
    setRouteDetail(null);
    setBuses([]);
    setSelectedBusId("");
    setSearchResults([]);
    setLoadingSearch(true);
    setApiError("");
    try {
      const matches = await fetchMatchingRoutes(
        search.query,
        search.originStopId,
        search.destinationStopId,
        controller.signal,
      );
      if (searchRequestRef.current !== requestId) return false;
      const results = await Promise.all(
        (matches || []).map(async (route) => {
          if (!route.active_bus_count) return { route, buses: [] };
          try {
            const params = new URLSearchParams({ route_id: route.route_id });
            if (search.destinationStopId)
              params.set("destination_stop_id", search.destinationStopId);
            const live = await apiRequest(`buses/live/?${params}`, {
              signal: controller.signal,
            });
            return { route, buses: live.buses || [] };
          } catch (error) {
            if (controller.signal.aborted) throw error;
            return { route, buses: [], error: error.message };
          }
        }),
      );
      if (searchRequestRef.current !== requestId) return false;
      setSearchResults(results);
      setLastRefresh(new Date());
      return results.some((result) => result.buses.length > 0);
    } catch (error) {
      if (searchRequestRef.current === requestId && error.name !== "AbortError")
        setApiError(error.message);
      return false;
    } finally {
      if (searchRequestRef.current === requestId) {
        setLoadingSearch(false);
        searchAbortRef.current = null;
      }
    }
  };

  const searchRoutes = async () => {
    const search = { query, originStopId, destinationStopId };
    if (Boolean(originStopId) !== Boolean(destinationStopId)) {
      setApiError("Choose both a source and destination, or clear both.");
      return;
    }
    const hasBuses = await runSearch(search);
    if (hasBuses) await saveRecentSearch(search);
  };

  const runRecentSearch = async (search) => {
    const hasBuses = await runSearch(search);
    if (hasBuses) await saveRecentSearch(search);
  };

  const openActiveRoute = async (route) => {
    searchAbortRef.current?.abort();
    const controller = new AbortController();
    const requestId = searchRequestRef.current + 1;
    searchRequestRef.current = requestId;
    searchAbortRef.current = controller;
    searchCriteriaRef.current = {
      query: "",
      originStopId: "",
      destinationStopId: "",
      routeId: route.route_id,
    };
    setOriginStopId("");
    setDestinationStopId("");
    setScreen("results");
    setSelectedRoute(null);
    setRouteDetail(null);
    setBuses([]);
    setSelectedBusId("");
    setSearchResults([]);
    setLoadingSearch(true);
    setApiError("");
    try {
      const live = await apiRequest(
        `buses/live/?route_id=${encodeURIComponent(route.route_id)}`,
        { signal: controller.signal },
      );
      if (searchRequestRef.current !== requestId) return;
      setSearchResults([{ route, buses: live.buses || [] }]);
      setLastRefresh(new Date());
    } catch (error) {
      if (searchRequestRef.current === requestId && error.name !== "AbortError")
        setSearchResults([{ route, buses: [], error: error.message }]);
    } finally {
      if (searchRequestRef.current === requestId) {
        setLoadingSearch(false);
        searchAbortRef.current = null;
      }
    }
  };

  useEffect(() => {
    if (screen !== "results" || loadingSearch) return undefined;
    const requestId = searchRequestRef.current;
    let active = true;
    let timer;
    let controller;

    const refreshResults = async () => {
      const criteria = searchCriteriaRef.current;
      if (!criteria) return;
      controller = new AbortController();
      searchAbortRef.current = controller;
      try {
        const matches = criteria.routeId
          ? searchResultsRef.current.map((item) => item.route)
          : await fetchMatchingRoutes(
              criteria.query,
              criteria.originStopId,
              criteria.destinationStopId,
              controller.signal,
            );
        const refreshedResults = await Promise.all(
          matches.map(async (route) => {
            if (!criteria.routeId && !route.active_bus_count)
              return { route, buses: [] };
            try {
              const params = new URLSearchParams({ route_id: route.route_id });
              const destinationStopId =
                criteria.destinationStopId || "";
              if (destinationStopId)
                params.set("destination_stop_id", destinationStopId);
              const live = await apiRequest(`buses/live/?${params}`, {
                signal: controller.signal,
              });
              return { route, buses: live.buses || [] };
            } catch (error) {
              if (controller.signal.aborted) throw error;
              return { route, buses: [], error: error.message };
            }
          }),
        );
        if (active && searchRequestRef.current === requestId) {
          setSearchResults(refreshedResults);
          setLastRefresh(new Date());
          setApiError("");
        }
      } catch (error) {
        if (
          active &&
          searchRequestRef.current === requestId &&
          error.name !== "AbortError"
        ) {
          setApiError(`Could not refresh search results: ${error.message}`);
        }
      } finally {
        if (searchAbortRef.current === controller)
          searchAbortRef.current = null;
        if (active && searchRequestRef.current === requestId)
          timer = setTimeout(refreshResults, REFRESH_INTERVAL_MS);
      }
    };

    timer = setTimeout(refreshResults, REFRESH_INTERVAL_MS);
    return () => {
      active = false;
      clearTimeout(timer);
      controller?.abort();
      if (searchAbortRef.current === controller) searchAbortRef.current = null;
    };
  }, [loadingSearch, screen]);

  const selectBus = async (route, bus) => {
    searchRequestRef.current += 1;
    searchAbortRef.current?.abort();
    searchAbortRef.current = null;
    setSelectedBusId(bus.bus_id);
    try {
      const loaded = await selectRoute(route);
      if (!loaded) return;
      setSelectedBusId(bus.bus_id);
      setScreen("route");
      return true;
    } catch (error) {
      setApiError(error.message);
      return false;
    }
  };

  const handleAccountPress = async () => {
    if (!authenticated) {
      setLoginVisible(true);
      return;
    }
    try {
      const { csrf_token: csrfToken } = await apiRequest("auth/csrf/");
      await apiPost("auth/logout/", {}, csrfToken);
      setAuthenticated(false);
      setApiError("");
    } catch (error) {
      setApiError(error.message);
    }
  };

  return (
    <LanguageContext.Provider value={language}>
      <ThemeContext.Provider value={isDarkTheme}>
      <SafeAreaView
        ref={appRootRef}
        style={themeStyle(styles.safeArea, isDarkTheme)}
      >
        <StatusBar
          barStyle={isDarkTheme ? "light-content" : "dark-content"}
          backgroundColor={isDarkTheme ? "#121a16" : "#f4f8f6"}
        />
        <ScrollView
          ref={contentRef}
          contentContainerStyle={[
            styles.content,
            Platform.OS === "android" && styles.contentWithBottomNav,
          ]}
          keyboardShouldPersistTaps="handled"
        >
          <View style={styles.header}>
            <View style={styles.brandGroup}>
              <View style={styles.brandMark}>
                <Text style={styles.brandMarkText}>s</Text>
              </View>
              <Text style={styles.brand}>Swaym Yatri</Text>
            </View>
            {Platform.OS === "android" && (
              <Pressable
                accessibilityRole="button"
                accessibilityLabel="Open navigation menu"
                onPress={() => setDrawerVisible(true)}
                style={styles.menuButton}
              >
                <Text style={styles.menuButtonText}>☰</Text>
              </Pressable>
            )}
          </View>

          {Platform.OS !== "android" && (
            <View style={styles.topNavigation}>
              <Pressable
                accessibilityRole="button"
                onPress={() => {
                  setScreen("search");
                  contentRef.current?.scrollTo({ y: 0, animated: true });
                }}
                style={styles.navChip}
              >
                <Text style={styles.navChipText}>
                  {language === "Hindi"
                    ? "यात्रा"
                    : language === "Marathi"
                      ? "प्रवास"
                      : "Track"}
                </Text>
              </Pressable>
              <Pressable
                accessibilityRole="button"
                onPress={() => setActiveTool("theme")}
                style={styles.navChip}
              >
                <Text style={styles.navChipText}>
                  {language === "Hindi"
                    ? "थीम"
                    : language === "Marathi"
                      ? "रूप"
                      : "Theme"}
                </Text>
              </Pressable>
              <Pressable
                accessibilityRole="button"
                onPress={() => setActiveTool("language")}
                style={styles.navChip}
              >
                <Text style={styles.navChipText}>{language}</Text>
              </Pressable>
              <Pressable
                accessibilityRole="button"
                onPress={() => setActiveTool("settings")}
                style={styles.navChip}
              >
                <Text style={styles.navChipText}>
                  {language === "Hindi"
                    ? "सेटिंग"
                    : language === "Marathi"
                      ? "सेटिंग्ज"
                      : "Settings"}
                </Text>
              </Pressable>
              <Pressable
                accessibilityRole="button"
                onPress={openGuide}
                style={styles.navChip}
              >
                <Text style={styles.navChipText}>
                  {language === "Hindi"
                    ? "गाइड"
                    : language === "Marathi"
                      ? "मार्गदर्शक"
                      : "Guide"}
                </Text>
              </Pressable>
            </View>
          )}

          {screen === "search" && (
            <>
              <View style={styles.intro}>
                <View style={styles.introCopy}>
                  <Text style={styles.eyebrow}>
                    <Text style={styles.eyebrowDot}>●</Text> YOUR EVERYDAY CITY
                    GUIDE
                  </Text>
                  <Text style={styles.title}>Where are you headed today?</Text>
                  <Text style={styles.muted}>
                    Start with your bus. The rest of your city is just around
                    the corner.
                  </Text>
                </View>
                <View style={styles.introStats}>
                  <Text style={styles.introStatIcon}>↗</Text>
                  <View>
                    <Text style={styles.introStatTitle}>10 sec</Text>
                    <Text style={styles.introStatCaption}>
                      Data check interval
                    </Text>
                  </View>
                </View>
              </View>

              <View
                collapsable={false}
                style={styles.hero}
              >
                <View style={styles.trackerHeading}>
                  <View style={styles.sectionIcon}>
                    <Text style={styles.sectionIconText}>↗</Text>
                  </View>
                  <View style={styles.trackerHeadingCopy}>
                    <Text style={styles.trackerTitle}>
                      Find buses on your route
                    </Text>
                    <Text style={styles.trackerSubtitle}>
                      Choose your stops to see available buses and where each
                      one is.
                    </Text>
                  </View>
                </View>
                <StopSelector
                  label="From"
                  stops={stops}
                  value={originStopId}
                  onChange={setOriginStopId}
                  loading={loadingStops}
                  onRetry={loadStops}
                  targetRef={fromStopTargetRef}
                />
                <Pressable
                  accessibilityRole="button"
                  accessibilityLabel="Swap origin and destination"
                  onPress={() => {
                    setOriginStopId(destinationStopId);
                    setDestinationStopId(originStopId);
                  }}
                  style={styles.swapButton}
                >
                  <Text style={styles.swapButtonText}>⇅</Text>
                </Pressable>
                <StopSelector
                  label="To"
                  stops={stops.filter((stop) => stop.stop_id !== originStopId)}
                  value={destinationStopId}
                  onChange={setDestinationStopId}
                  loading={loadingStops}
                  onRetry={loadStops}
                  containerStyle={styles.stopSelectorAfterSwap}
                  targetRef={toStopTargetRef}
                />
                <View style={styles.searchRow}>
                  <TextInput
                    accessibilityLabel="Search bus routes"
                    onChangeText={setQuery}
                    onSubmitEditing={searchRoutes}
                    placeholder="Search route number or name"
                    placeholderTextColor="#7b8c91"
                    returnKeyType="search"
                    style={[styles.input, styles.searchInput]}
                    value={query}
                  />
                  <Button
                    disabled={
                      loadingRoutes ||
                      Boolean(originStopId) !== Boolean(destinationStopId)
                    }
                    onPress={searchRoutes}
                    targetRef={findBusesTargetRef}
                  >
                    Find buses
                  </Button>
                </View>
              </View>

              <View style={styles.recentSearchSection}>
                <View style={styles.recentSearchHeading}>
                  <View>
                    <Text style={styles.sectionTitle}>Recent searches</Text>
                    <Text style={styles.muted}>
                      Saved on this device until you remove them.
                    </Text>
                  </View>
                  <Text style={styles.recentSearchCount}>
                    {recentSearches.length}
                  </Text>
                </View>
                {recentSearches.map((search) => {
                  const from =
                    stops.find((stop) => stop.stop_id === search.originStopId)
                      ?.stop_name || "Any starting stop";
                  const to =
                    stops.find(
                      (stop) => stop.stop_id === search.destinationStopId,
                    )?.stop_name || "Any destination";
                  return (
                    <View key={search.searchId} style={styles.recentSearchRow}>
                      <Pressable
                        accessibilityRole="button"
                        accessibilityLabel={`Search again from ${from} to ${to}`}
                        onPress={() => runRecentSearch(search)}
                        style={({ pressed }) => [
                          styles.recentSearchOpen,
                          pressed && styles.cardPressed,
                        ]}
                      >
                        <Text style={styles.recentSearchRoute}>
                          {from} → {to}
                        </Text>
                        {search.query ? (
                          <Text style={styles.recentSearchQuery}>
                            Route: {search.query}
                          </Text>
                        ) : null}
                      </Pressable>
                      <Pressable
                        accessibilityRole="button"
                        accessibilityLabel={`Delete recent search from ${from} to ${to}`}
                        onPress={() => deleteRecentSearch(search.searchId)}
                        style={styles.recentSearchDelete}
                      >
                        <Text style={styles.recentSearchDeleteText}>
                          Delete
                        </Text>
                      </Pressable>
                    </View>
                  );
                })}
                {recentSearchError ? (
                  <Text accessibilityRole="alert" style={styles.errorText}>
                    {recentSearchError}
                  </Text>
                ) : null}
                {recentSearches.length === 0 ? (
                  <Text style={styles.muted}>
                    Your searches will appear here.
                  </Text>
                ) : null}
              </View>

              <View style={styles.recentSearchSection}>
                <View style={styles.recentSearchHeading}>
                  <View>
                    <Text style={styles.sectionTitle}>
                      Active buses right now
                    </Text>
                    <Text style={styles.muted}>
                      {loadingRoutes
                        ? "Checking active shifts…"
                        : `${activeRoutesPreview.length} routes running`}
                    </Text>
                  </View>
                  <Text style={styles.recentSearchCount}>
                    {totalActiveNetworkBuses}
                  </Text>
                </View>
                {activeRoutesPreview.map((route, index) => (
                  <Pressable
                    accessibilityRole="button"
                    key={route.route_id}
                    onPress={() => openActiveRoute(route)}
                    targetRef={index === 0 ? activeRouteTargetRef : undefined}
                    style={({ pressed }) => [
                      styles.routeCard,
                      pressed && styles.cardPressed,
                    ]}
                  >
                    <View style={styles.routeBadge}>
                      <Text style={styles.routeBadgeText}>
                        {route.route_id.replace("route-", "")}
                      </Text>
                    </View>
                    <View style={styles.routeCopy}>
                      <Text style={styles.routeName}>{route.route_name}</Text>
                      <Text style={styles.muted}>
                        {route.active_bus_count} active{" "}
                        {route.active_bus_count === 1 ? "bus" : "buses"} ·{" "}
                        {route.stop_count} stops
                      </Text>
                    </View>
                    <Text style={styles.resultBusAction}>Track →</Text>
                  </Pressable>
                ))}
                {!loadingRoutes && activeRoutesPreview.length === 0 ? (
                  <Text style={styles.muted}>
                    No active buses running right now. Search stops above to
                    view schedules.
                  </Text>
                ) : null}
              </View>
            </>
          )}

          {screen === "results" && (
            <View style={styles.resultsScreen}>
              <View
                collapsable={false}
                style={styles.resultsHeader}
                targetRef={resultsFallbackTargetRef}
              >
                <View style={styles.introCopy}>
                  <Text style={styles.eyebrow}>YOUR TRIP</Text>
                  <Text style={styles.resultsTitle}>Choose a bus</Text>
                  <Text style={styles.muted}>
                    {stops.find((stop) => stop.stop_id === originStopId)
                      ?.stop_name || "Any starting stop"}{" "}
                    →{" "}
                    {stops.find((stop) => stop.stop_id === destinationStopId)
                      ?.stop_name || "Any destination"}
                  </Text>
                </View>
                <Pressable
                  accessibilityRole="button"
                  onPress={() => setScreen("search")}
                  style={styles.backButton}
                >
                  <Text style={styles.backButtonText}>Edit stops</Text>
                </Pressable>
              </View>
              <MapDisclosure>
                <View style={styles.mapCard}>
                  <Text style={styles.fieldLabel}>Live bus map</Text>
                  <TransitMap
                    buses={resultMapBuses}
                    stops={resultMapStops}
                    tileUrl={CONFIGURED_MAP_TILE_URL}
                  />
                </View>
              </MapDisclosure>
              {loadingSearch ? (
                <ActivityIndicator
                  color={isDarkTheme ? "#83c89c" : "#357764"}
                />
              ) : null}
              {!loadingSearch && searchResults.length === 0 && !apiError ? (
                <Text style={styles.emptyStateText}>
                  No routes match these stops. Try changing or swapping them.
                </Text>
              ) : null}
              {searchResults.map(
                ({ route, buses: routeBuses, error: busError }, index) => (
                  <View
                    collapsable={false}
                    key={route.route_id}
                    style={styles.resultRouteCard}
                    targetRef={index === 0 ? resultsTargetRef : undefined}
                  >
                    <View style={styles.resultRouteHeading}>
                      <View style={styles.routeCopy}>
                        <Text style={styles.sectionTitle}>
                          {route.route_name}
                        </Text>
                        <Text style={styles.muted}>
                          {stops.find(
                            (stop) => stop.stop_id === route.origin_stop_id,
                          )?.stop_name || "Route start"}{" "}
                          →{" "}
                          {stops.find(
                            (stop) =>
                              stop.stop_id === route.destination_stop_id,
                          )?.stop_name || "Route end"}
                        </Text>
                      </View>
                      <Text style={styles.resultBusCount}>
                        {routeBuses.length}{" "}
                        {routeBuses.length === 1 ? "bus" : "buses"}
                      </Text>
                    </View>
                    {routeBuses.map((bus) => {
                      const crowdStatus = getCrowdStatus(bus);
                      return (
                        <Pressable
                          accessibilityRole="button"
                          accessibilityLabel={`View route for bus ${bus.bus_registration}`}
                          key={bus.bus_id}
                          onPress={() => selectBus(route, bus)}
                          style={({ pressed }) => [
                            styles.resultBusCard,
                            pressed && styles.cardPressed,
                          ]}
                        >
                          <Text style={styles.activeBusIcon}>🚌</Text>
                          <View style={styles.activeBusCopy}>
                            <Text style={styles.activeBusRegistration}>
                              {bus.bus_registration}
                            </Text>
                            <Text style={styles.activeBusStop}>
                              At {bus.current_stop_name}
                            </Text>
                            <View
                              style={[
                                styles.crowdPill,
                                crowdStatus?.tone === "yellow" &&
                                  styles.crowdPillYellow,
                                crowdStatus?.tone === "orange" &&
                                  styles.crowdPillOrange,
                                crowdStatus?.tone === "red" &&
                                  styles.crowdPillRed,
                              ]}
                            >
                              <Text
                                style={[
                                  styles.crowdPillText,
                                  crowdStatus?.tone === "yellow" &&
                                    styles.crowdPillTextYellow,
                                  crowdStatus?.tone === "orange" &&
                                    styles.crowdPillTextOrange,
                                  crowdStatus?.tone === "red" &&
                                    styles.crowdPillTextRed,
                                ]}
                              >
                                {crowdStatus?.label || "CROWD DATA UNAVAILABLE"}{" "}
                                · {bus.passenger_count ?? "—"}/
                                {bus.capacity_total ?? 56}
                              </Text>
                            </View>
                          </View>
                          <Text style={styles.resultBusAction}>
                            View route →
                          </Text>
                        </Pressable>
                      );
                    })}
                    {busError ? (
                      <Text accessibilityRole="alert" style={styles.errorText}>
                        Could not load buses: {busError}
                      </Text>
                    ) : null}
                    {routeBuses.length === 0 && !busError ? (
                      <Text style={styles.muted}>
                        No active buses are available for this trip right now.
                      </Text>
                    ) : null}
                  </View>
                ),
              )}
            </View>
          )}

          {apiError ? (
            <Text accessibilityRole="alert" style={styles.errorText}>
              {apiError}
            </Text>
          ) : null}

          {screen === "route" && (
            <>
              <Pressable
                accessibilityRole="button"
                onPress={() => setScreen("results")}
                style={styles.routeBackButton}
              >
                <Text style={styles.backButtonText}>← Back to buses</Text>
              </Pressable>
              <View
                style={[
                  styles.dashboardGrid,
                  windowWidth >= 820 &&
                    selectedRoute &&
                    styles.dashboardGridWide,
                ]}
              >
                {selectedRoute && (
                  <View
                    style={[
                      styles.routePanel,
                      windowWidth >= 760 && styles.routePanelWide,
                    ]}
                  >
                    <View style={styles.routeHeading}>
                      <View style={styles.routeHeadingCopy}>
                        <Text style={styles.sectionTitle}>
                          {selectedRoute.route_name}
                        </Text>
                        <Text style={styles.muted}>
                          {translateText(
                            `${selectedRoute.stop_count} stops · ${buses.length} active ${buses.length === 1 ? "bus" : "buses"} running`,
                            language,
                          )}
                        </Text>
                      </View>
                      <View style={styles.routeMeta}>
                        <View style={styles.dataBadge}>
                          <Text style={styles.dataBadgeText}>
                            LIVE TELEMETRY
                          </Text>
                        </View>
                      </View>
                    </View>
                    <Text style={styles.muted}>
                      Route:{" "}
                      {stops.find(
                        (stop) => stop.stop_id === selectedRoute.origin_stop_id,
                      )?.stop_name || "Start"}{" "}
                      →{" "}
                      {stops.find(
                        (stop) =>
                          stop.stop_id === selectedRoute.destination_stop_id,
                      )?.stop_name || "End"}
                    </Text>
                    {loadingRoute ? (
                      <ActivityIndicator
                        color={isDarkTheme ? "#83c89c" : "#087e75"}
                      />
                    ) : null}
                    {routeDetail && (
                      <>
                        <Text style={styles.fieldLabel}>
                          Your trip: {boardingStop?.stop_name || "Start"} →{" "}
                          {targetEndStop?.stop_name || "Destination"}
                        </Text>
                        <View
                          collapsable={false}
                          targetRef={routeProgressTargetRef}
                        >
                          <Text style={styles.fieldLabel}>Route progress</Text>
                          <RouteProgress
                            stops={visibleStops}
                            bus={selectedBus}
                            sourceStopId={originStopId}
                            destinationStopId={destinationStopId}
                            boardingStopId={selectedStopId}
                            currentStopSequence={currentStopSequence}
                            stopEtas={stopEtas}
                            onSelectStop={setSelectedStopId}
                          />
                        </View>
                        <MapDisclosure>
                          <View style={styles.mapCard}>
                            <Text style={styles.fieldLabel}>Live bus map</Text>
                            <TransitMap
                              buses={selectedMapBuses}
                              stops={routeDetail.route_stops}
                              tileUrl={CONFIGURED_MAP_TILE_URL}
                            />
                          </View>
                        </MapDisclosure>

                        {selectedBus && (
                          <View style={styles.busStatusCard}>
                            <View style={styles.busStatusHeading}>
                              <Text style={styles.busStatusIcon}>🚌</Text>
                              <View style={styles.busStatusIdentity}>
                                <Text style={styles.busStatusEyebrow}>
                                  Active Vehicle · {selectedBus.bus_id}
                                </Text>
                                <Text style={styles.busStatusRegistration}>
                                  {selectedBus.bus_registration}
                                </Text>
                              </View>
                              <View
                                style={[
                                  styles.busStatusBadge,
                                  selectedBus.is_stale &&
                                    styles.busStatusBadgeStale,
                                ]}
                              >
                                <Text
                                  style={[
                                    styles.busStatusBadgeText,
                                    selectedBus.is_stale &&
                                      styles.busStatusBadgeTextStale,
                                  ]}
                                >
                                  {selectedBus.is_stale
                                    ? "Last known GPS"
                                    : "Live GPS"}
                                </Text>
                              </View>
                            </View>
                            <View style={styles.busStatusArrivalPanel}>
                              <Text style={styles.busStatusArrivalLabel}>
                                {selectedJourney.label}
                              </Text>
                              <Text style={styles.busStatusArrival}>
                                {arrivalLabel}
                              </Text>
                              {arrivalDetail ? (
                                <Text style={styles.busStatusArrivalDetail}>
                                  {arrivalDetail}
                                </Text>
                              ) : null}
                            </View>
                            <View style={styles.busStatusLocationRow}>
                              <Text style={styles.busStatusLocationMarker}>
                                ●
                              </Text>
                              <View>
                                <Text style={styles.busStatusLocationLabel}>
                                  Current nearest stop
                                </Text>
                                <Text style={styles.busStatusLocation}>
                                  {selectedBus.current_stop_name}
                                </Text>
                              </View>
                            </View>
                            {selectedCrowdStatus ? (
                              <View
                                style={[
                                  styles.crowdPill,
                                  selectedCrowdStatus.tone === "yellow" &&
                                    styles.crowdPillYellow,
                                  selectedCrowdStatus.tone === "orange" &&
                                    styles.crowdPillOrange,
                                  selectedCrowdStatus.tone === "red" &&
                                    styles.crowdPillRed,
                                ]}
                              >
                                <Text
                                  style={[
                                    styles.crowdPillText,
                                    selectedCrowdStatus.tone === "yellow" &&
                                      styles.crowdPillTextYellow,
                                    selectedCrowdStatus.tone === "orange" &&
                                      styles.crowdPillTextOrange,
                                    selectedCrowdStatus.tone === "red" &&
                                      styles.crowdPillTextRed,
                                  ]}
                                >
                                  ● {selectedCrowdStatus.label} (
                                  {selectedBus.passenger_count ?? 0}/
                                  {selectedBus.capacity_total ?? 56} seats)
                                </Text>
                              </View>
                            ) : null}
                            <View style={styles.busStatusFooter}>
                              <Text style={styles.busStatusFooterText}>
                                Speed{" "}
                                <Text style={styles.busStatusFooterStrong}>
                                  {selectedBus.speed_kmh} km/h
                                </Text>
                              </Text>
                              {lastRefresh && (
                                <Text style={styles.busStatusFooterText}>
                                  {translateText(
                                    `Synced ${formatUpdated(lastRefresh)}`,
                                    language,
                                  )}
                                </Text>
                              )}
                            </View>
                          </View>
                        )}

                        {busesLoaded && buses.length === 0 && (
                          <View style={styles.emptyState}>
                            <Text style={styles.emptyTitle}>
                              No active bus dispatched on this route
                            </Text>
                            <Text style={styles.muted}>
                              Route stops and live fares remain available while
                              waiting for an active shift.
                            </Text>
                          </View>
                        )}
                        {buses.length > 0 && (
                          <View style={styles.activeBusHeading}>
                            <Text style={styles.fieldLabel}>
                              {buses.length > 1
                                ? "All active buses on this route"
                                : "Active bus on this route"}
                            </Text>
                            <Text style={styles.muted}>
                              Tap a bus to inspect live telemetry
                            </Text>
                          </View>
                        )}
                        {buses.map((bus) => {
                          return (
                            <Pressable
                              accessibilityRole="button"
                              accessibilityState={{
                                selected: bus.bus_id === selectedBusId,
                              }}
                              key={bus.bus_id}
                              onPress={() => setSelectedBusId(bus.bus_id)}
                              style={[
                                styles.activeBusCard,
                                bus.bus_id === selectedBusId &&
                                  styles.activeBusCardSelected,
                              ]}
                            >
                              <Text style={styles.activeBusIcon}>🚌</Text>
                              <View style={styles.activeBusCopy}>
                                <Text style={styles.activeBusRegistration}>
                                  {bus.bus_registration}
                                </Text>
                                <Text style={styles.activeBusStop}>
                                  At {bus.current_stop_name} ·{" "}
                                  {bus.crowdedness_label}
                                </Text>
                              </View>
                              <View style={styles.busSelectorMeta}>
                                <Text
                                  style={[
                                    styles.busSelectionLabel,
                                    bus.bus_id === selectedBusId &&
                                      styles.busSelectionLabelSelected,
                                  ]}
                                >
                                  {bus.bus_id === selectedBusId
                                    ? "Tracking"
                                    : "Inspect"}
                                </Text>
                              </View>
                            </Pressable>
                          );
                        })}
                        {!busesLoaded && !apiError ? (
                          <ActivityIndicator
                            color={isDarkTheme ? "#83c89c" : "#357764"}
                          />
                        ) : null}

                        <View style={styles.bottomInfo}>
                          <View style={styles.infoCard}>
                            <Text style={styles.infoIcon}>₹</Text>
                            <View style={styles.infoCopy}>
                              <Text style={styles.infoLabel}>
                                STANDARD TRIP FARE
                              </Text>
                              <Text style={styles.infoValue}>
                                {segmentFare
                                  ? `₹${Number(segmentFare.fare).toFixed(2)}`
                                  : routeDetail.fare_rule
                                    ? `From ₹${routeDetail.fare_rule.base_fare}`
                                    : "Fare unavailable"}
                              </Text>
                              <Text style={styles.infoCaption}>
                                {boardingStop && targetEndStop
                                  ? `${boardingStop.stop_name} → ${targetEndStop.stop_name}${segmentDistanceKm != null ? ` · ${segmentDistanceKm.toFixed(1)} km` : ""}${adminDiscountPct > 0 ? ` · ${adminDiscountPct}% route discount active` : ""}`
                                  : "Choose a starting stop and destination"}
                              </Text>
                            </View>
                          </View>
                        </View>
                      </>
                    )}
                  </View>
                )}
              </View>

              <View style={styles.discoverSection}>
                <Text style={styles.eyebrow}>LIVE NETWORK TELEMETRY</Text>
                <Text style={styles.discoverTitle}>Trip & fleet overview</Text>
                <View style={styles.discoverCard}>
                  <Text style={styles.discoverIcon}>₹</Text>
                  <View style={styles.discoverCopy}>
                    <Text style={styles.discoverName}>
                      {segmentFare
                        ? `Standard trip fare: ₹${Number(segmentFare.fare).toFixed(2)}`
                        : routeDetail?.fare_rule
                          ? `Base fare ₹${routeDetail.fare_rule.base_fare} + ₹${routeDetail.fare_rule.per_km_rate}/km`
                          : "Select origin & destination for exact fare"}
                    </Text>
                    <Text style={styles.discoverCaption}>
                      {boardingStop && targetEndStop
                        ? `${boardingStop.stop_name} → ${targetEndStop.stop_name}${adminDiscountPct > 0 ? ` · ${adminDiscountPct}% route discount applied` : ""}`
                        : "Live PostGIS fare rule"}
                    </Text>
                  </View>
                </View>
                <View style={styles.discoverCard}>
                  <Text style={styles.discoverIcon}>↗</Text>
                  <View style={styles.discoverCopy}>
                    <Text style={styles.discoverName}>
                      {translateText(
                        `${totalActiveNetworkBuses} active buses across ${routes.length} routes`,
                        language,
                      )}
                    </Text>
                    <Text style={styles.discoverCaption}>
                      {lastRefresh
                        ? translateText(
                            `Last synced ${formatUpdated(lastRefresh)} · 10 sec refresh`,
                            language,
                          )
                        : "Connected to TRIXUL PostGIS backend"}
                    </Text>
                  </View>
                </View>
              </View>
            </>
          )}

          {screen === "search" && Platform.OS !== "android" && (
            <View style={styles.bottomTools}>
              <Text style={styles.sectionTitle}>More ways we can help</Text>
              <View style={styles.toolGrid}>
                <Pressable
                  accessibilityRole="button"
                  onPress={() => {
                    setScreen("search");
                    contentRef.current?.scrollTo({ y: 0, animated: true });
                  }}
                  style={styles.toolCard}
                >
                  <Text style={styles.toolIcon}>↗</Text>
                  <Text style={styles.toolTitle}>
                    {language === "Hindi"
                      ? "रूट ट्रैक करें"
                      : language === "Marathi"
                        ? "मार्ग ट्रॅक करा"
                        : "Track a route"}
                  </Text>
                  <Text style={styles.toolCopy}>
                    {language === "Hindi"
                      ? "बसें खोजें और उनका लाइव रूट देखें।"
                      : language === "Marathi"
                        ? "बस शोधा आणि त्यांचा थेट मार्ग पहा."
                        : "Find buses and follow their live stops."}
                  </Text>
                </Pressable>
                <Pressable
                  accessibilityRole="button"
                  onPress={() => {
                    setFeedbackKind("Feedback");
                    setFeedbackSent(false);
                    setActiveTool("feedback");
                  }}
                  style={styles.toolCard}
                >
                  <Text style={styles.toolIcon}>✎</Text>
                  <Text style={styles.toolTitle}>
                    {language === "Hindi"
                      ? "प्रतिक्रिया"
                      : language === "Marathi"
                        ? "अभिप्राय"
                        : "Feedback"}
                  </Text>
                  <Text style={styles.toolCopy}>
                    {language === "Hindi"
                      ? "बताएं कि क्या बेहतर हो सकता है।"
                      : language === "Marathi"
                        ? "काय सुधारता येईल ते सांगा."
                        : "Tell us what could work better."}
                  </Text>
                </Pressable>
                <Pressable
                  accessibilityRole="button"
                  onPress={openGuide}
                  style={styles.toolCard}
                >
                  <Text style={styles.toolIcon}>?</Text>
                  <Text style={styles.toolTitle}>
                    {language === "Hindi"
                      ? "मदद और गाइड"
                      : language === "Marathi"
                        ? "मदत आणि मार्गदर्शक"
                        : "Help & guide"}
                  </Text>
                  <Text style={styles.toolCopy}>
                    {language === "Hindi"
                      ? "यात्रा की योजना के आसान चरण देखें।"
                      : language === "Marathi"
                        ? "प्रवासाचे सोपे टप्पे पहा."
                        : "See simple steps to plan a trip."}
                  </Text>
                </Pressable>
              </View>
            </View>
          )}

          <Text style={styles.footer}>
            Swaym Yatri · Connected to TRIXUL PostGIS & ETM Telemetry
          </Text>
        </ScrollView>
        {Platform.OS === "android" && (
          <View style={styles.bottomNav}>
            <Pressable
              accessibilityRole="button"
              accessibilityLabel="Track a route"
              accessibilityState={{ selected: activeBottomTab === "tracker" }}
              onPress={() => {
                setActiveBottomTab("tracker");
                setScreen("search");
                contentRef.current?.scrollTo({ y: 0, animated: true });
              }}
              style={styles.bottomNavItem}
            >
              <View
                style={[
                  styles.bottomNavIconPill,
                  activeBottomTab === "tracker" &&
                    styles.bottomNavIconPillActive,
                ]}
              >
                <Text
                  style={[
                    styles.bottomNavIcon,
                    activeBottomTab === "tracker" && styles.bottomNavIconActive,
                  ]}
                >
                  ↗
                </Text>
              </View>
              <Text
                style={[
                  styles.bottomNavText,
                  activeBottomTab === "tracker" && styles.bottomNavTextActive,
                ]}
              >
                Tracker
              </Text>
            </Pressable>
            <Pressable
              accessibilityRole="button"
              accessibilityLabel="Send feedback"
              accessibilityState={{ selected: activeBottomTab === "feedback" }}
              onPress={() => {
                setActiveBottomTab("feedback");
                setFeedbackKind("Feedback");
                setFeedbackSent(false);
                setActiveTool("feedback");
              }}
              style={styles.bottomNavItem}
            >
              <View
                style={[
                  styles.bottomNavIconPill,
                  activeBottomTab === "feedback" &&
                    styles.bottomNavIconPillActive,
                ]}
              >
                <Text
                  style={[
                    styles.bottomNavIcon,
                    activeBottomTab === "feedback" &&
                      styles.bottomNavIconActive,
                  ]}
                >
                  ✎
                </Text>
              </View>
              <Text
                style={[
                  styles.bottomNavText,
                  activeBottomTab === "feedback" && styles.bottomNavTextActive,
                ]}
              >
                Feedback
              </Text>
            </Pressable>
            <Pressable
              accessibilityRole="button"
              accessibilityLabel="Help and guide"
              accessibilityState={{ selected: activeBottomTab === "help" }}
              onPress={() => {
                setActiveBottomTab("help");
                openGuide();
              }}
              style={styles.bottomNavItem}
            >
              <View
                style={[
                  styles.bottomNavIconPill,
                  activeBottomTab === "help" && styles.bottomNavIconPillActive,
                ]}
              >
                <Text
                  style={[
                    styles.bottomNavIcon,
                    activeBottomTab === "help" && styles.bottomNavIconActive,
                  ]}
                >
                  ?
                </Text>
              </View>
              <Text
                style={[
                  styles.bottomNavText,
                  activeBottomTab === "help" && styles.bottomNavTextActive,
                ]}
              >
                Help
              </Text>
            </Pressable>
            <Pressable
              accessibilityRole="button"
              accessibilityLabel={authenticated ? "Sign out" : "Sign in"}
              accessibilityState={{ selected: activeBottomTab === "account" }}
              onPress={() => {
                setActiveBottomTab("account");
                handleAccountPress();
              }}
              style={styles.bottomNavItem}
            >
              <View
                style={[
                  styles.bottomNavIconPill,
                  activeBottomTab === "account" &&
                    styles.bottomNavIconPillActive,
                ]}
              >
                <Text
                  style={[
                    styles.bottomNavIcon,
                    activeBottomTab === "account" && styles.bottomNavIconActive,
                  ]}
                >
                  ♙
                </Text>
              </View>
              <Text
                style={[
                  styles.bottomNavText,
                  activeBottomTab === "account" && styles.bottomNavTextActive,
                ]}
              >
                Account
              </Text>
            </Pressable>
          </View>
        )}
        {Platform.OS === "android" && (
          <Modal
            animationType="none"
            onRequestClose={() => setDrawerVisible(false)}
            transparent
            visible={drawerVisible}
          >
            <View style={styles.drawerBackdrop}>
              <Pressable
                accessibilityLabel="Close navigation menu"
                onPress={() => setDrawerVisible(false)}
                style={styles.drawerScrim}
              />
              <Animated.View
                style={[
                  themeStyle(styles.drawerPanel, isDarkTheme),
                  {
                    width: drawerWidth,
                    transform: [{ translateX: drawerOffset }],
                  },
                ]}
              >
                <View style={styles.drawerHeading}>
                  <View style={styles.brandGroup}>
                    <View style={styles.brandMark}>
                      <Text style={styles.brandMarkText}>s</Text>
                    </View>
                    <Text style={styles.brand}>Swaym Yatri</Text>
                  </View>
                  <Pressable
                    accessibilityRole="button"
                    accessibilityLabel="Close menu"
                    onPress={() => setDrawerVisible(false)}
                    style={styles.modalClose}
                  >
                    <Text style={styles.modalCloseText}>×</Text>
                  </Pressable>
                </View>
                <Pressable
                  accessibilityRole="button"
                  onPress={() => {
                    setDrawerVisible(false);
                    setScreen("search");
                    contentRef.current?.scrollTo({ y: 0, animated: true });
                  }}
                  style={styles.drawerItem}
                >
                  <Text style={styles.drawerItemIcon}>↗</Text>
                  <Text style={styles.drawerItemText}>Track route</Text>
                </Pressable>
                <Pressable
                  accessibilityRole="button"
                  onPress={() => {
                    setDrawerVisible(false);
                    setActiveTool("theme");
                  }}
                  style={styles.drawerItem}
                >
                  <Text style={styles.drawerItemIcon}>◐</Text>
                  <Text style={styles.drawerItemText}>Theme</Text>
                </Pressable>
                <Pressable
                  accessibilityRole="button"
                  onPress={() => {
                    setDrawerVisible(false);
                    setActiveTool("language");
                  }}
                  style={styles.drawerItem}
                >
                  <Text style={styles.drawerItemIcon}>文</Text>
                  <Text style={styles.drawerItemText}>Language</Text>
                </Pressable>
                <Pressable
                  accessibilityRole="button"
                  onPress={() => {
                    setDrawerVisible(false);
                    setActiveTool("settings");
                  }}
                  style={styles.drawerItem}
                >
                  <Text style={styles.drawerItemIcon}>⚙</Text>
                  <Text style={styles.drawerItemText}>Settings</Text>
                </Pressable>
                <Pressable
                  accessibilityRole="button"
                  onPress={() => {
                    setDrawerVisible(false);
                    openGuide();
                  }}
                  style={styles.drawerItem}
                >
                  <Text style={styles.drawerItemIcon}>ⓘ</Text>
                  <Text style={styles.drawerItemText}>How to use</Text>
                </Pressable>
                <Pressable
                  accessibilityRole="button"
                  onPress={() => {
                    setDrawerVisible(false);
                    handleAccountPress();
                  }}
                  style={styles.drawerItem}
                >
                  <Text style={styles.drawerItemIcon}>♙</Text>
                  <Text style={styles.drawerItemText}>
                    {authenticated ? "Sign out" : "Sign in"}
                  </Text>
                </Pressable>
              </Animated.View>
            </View>
          </Modal>
        )}
        <Modal
          animationType="slide"
          onRequestClose={() => setActiveTool("")}
          transparent
          visible={
            Boolean(activeTool) &&
            activeTool !== "guide" &&
            activeTool !== "help"
          }
        >
          <View style={styles.toolModalBackdrop}>
            <View
          style={[
            styles.toolModalCard,
            activeTool === "phrasebook" && styles.phrasebookModalCard,
          ]}
            >
              <View style={styles.toolModalHeader}>
                <Text style={styles.toolModalTitle}>
              {activeTool === "help" || activeTool === "guide"
                    ? "How to use Swaym Yatri"
                    : activeTool === "theme"
                      ? "Choose a theme"
                      : activeTool === "language"
                        ? "Choose a language"
                    : activeTool === "phrasebook"
                      ? "Everyday travel phrases"
                      : activeTool === "organization"
                        ? "Choose an organization"
                        : activeTool === "feedback"
                          ? feedbackKind
                          : "Settings"}
                </Text>
                <Pressable
                  accessibilityRole="button"
                  accessibilityLabel="Close"
                  onPress={() => setActiveTool("")}
                  style={styles.modalClose}
                >
                  <Text style={styles.modalCloseText}>×</Text>
                </Pressable>
              </View>
              {activeTool === "theme" ? (
                <View style={styles.settingsOptions}>
                  <Text style={styles.toolCopy}>
                    Choose System to follow your phone’s display setting.
                  </Text>
                  {["system", "light", "dark"].map((value) => (
                    <Pressable
                      key={value}
                      accessibilityRole="button"
                      accessibilityState={{ selected: theme === value }}
                      onPress={async () => {
                        setTheme(value);
                        setActiveTool("");
                        try {
                          await AsyncStorage.setItem(
                            "@swaym-yatri/theme",
                            value,
                          );
                        } catch {}
                      }}
                      style={styles.settingsRow}
                    >
                      <Text style={styles.settingsRowText}>
                        {value === "system"
                          ? "◉  System default"
                          : value === "light"
                            ? "☀  Light"
                            : "☾  Dark"}
                      </Text>
                      <Text style={styles.muted}>
                        {theme === value ? "Selected" : ""}
                      </Text>
                    </Pressable>
                  ))}
                </View>
              ) : null}
              {activeTool === "language" ? (
                <View style={styles.settingsOptions}>
                  {["English", "Hindi", "Marathi"].map((value) => (
                    <Pressable
                      key={value}
                      accessibilityRole="button"
                      onPress={async () => {
                        setLanguage(value);
                        setActiveTool("");
                        try {
                          await AsyncStorage.setItem(
                            "@swaym-yatri/language",
                            value,
                          );
                        } catch {}
                      }}
                      style={styles.settingsRow}
                    >
                      <Text style={styles.settingsRowText}>{value}</Text>
                      <Text style={styles.muted}>
                        {language === value ? "Selected" : ""}
                      </Text>
                    </Pressable>
                  ))}
                  <Pressable
                    accessibilityRole="button"
                    onPress={() => setActiveTool("phrasebook")}
                    style={styles.settingsRow}
                  >
                    <Text style={styles.settingsRowText}>
                      Everyday travel phrases
                    </Text>
                    <Text style={styles.muted}>Open ›</Text>
                  </Pressable>
                </View>
              ) : null}
              {activeTool === "phrasebook" ? (
                <EverydayPhrasebook language={language} />
              ) : null}
              {activeTool === "organization" ? (
                <View style={styles.settingsOptions}>
                  <Text style={styles.toolCopy}>
                    Demo only. Choosing an organization is saved on this device
                    and does not filter or change data from the server.
                  </Text>
                  {demoOrganizations.map((value) => (
                    <Pressable
                      accessibilityRole="button"
                      accessibilityState={{ selected: organization === value }}
                      key={value}
                      onPress={async () => {
                        setOrganization(value);
                        setOrganizationError("");
                        try {
                          await AsyncStorage.setItem(ORGANIZATION_KEY, value);
                        } catch (error) {
                          setOrganizationError(
                            `Organization preference could not be saved: ${error.message}`,
                          );
                        }
                      }}
                      style={styles.settingsRow}
                    >
                      <Text style={styles.settingsRowText}>{value}</Text>
                      <Text style={styles.muted}>
                        {organization === value ? "Selected" : ""}
                      </Text>
                    </Pressable>
                  ))}
                  {organizationError ? (
                    <Text accessibilityRole="alert" style={styles.errorText}>
                      {organizationError}
                    </Text>
                  ) : null}
                </View>
              ) : null}
              {activeTool === "settings" ? (
                <View style={styles.settingsOptions}>
                  <Pressable
                    onPress={() => setActiveTool("theme")}
                    style={styles.settingsRow}
                  >
                    <Text style={styles.settingsRowText}>Theme</Text>
                    <Text style={styles.muted}>
                      {theme === "system"
                        ? "System default"
                        : theme === "light"
                          ? "Light"
                          : "Dark"}{" "}
                      ›
                    </Text>
                  </Pressable>
                  <Pressable
                    onPress={() => setActiveTool("language")}
                    style={styles.settingsRow}
                  >
                    <Text style={styles.settingsRowText}>Language</Text>
                    <Text style={styles.muted}>{language} ›</Text>
                  </Pressable>
                  <Pressable
                    onPress={() => setActiveTool("organization")}
                    style={styles.settingsRow}
                  >
                    <Text style={styles.settingsRowText}>Organization</Text>
                    <Text style={styles.muted}>{organization} ›</Text>
                  </Pressable>
                  <Pressable
                    onPress={() =>
                      Share.share({
                        title: "Swaym Yatri",
                        message: translateText(
                          "Plan your bus trip with Swaym Yatri.",
                          language,
                        ),
                      })
                    }
                    style={styles.settingsRow}
                  >
                    <Text style={styles.settingsRowText}>Share app</Text>
                    <Text style={styles.muted}>›</Text>
                  </Pressable>
                  <Pressable
                    onPress={() => {
                      setFeedbackKind("Report an issue");
                      setFeedbackSent(false);
                      setActiveTool("feedback");
                    }}
                    style={styles.settingsRow}
                  >
                    <Text style={styles.settingsRowText}>Report an issue</Text>
                    <Text style={styles.muted}>›</Text>
                  </Pressable>
                  <Pressable
                    onPress={() => {
                      setFeedbackKind("Suggestion");
                      setFeedbackSent(false);
                      setActiveTool("feedback");
                    }}
                    style={styles.settingsRow}
                  >
                    <Text style={styles.settingsRowText}>
                      Send a suggestion
                    </Text>
                    <Text style={styles.muted}>›</Text>
                  </Pressable>
                  <Pressable
                    onPress={() => {
                      openGuide();
                    }}
                    style={styles.settingsRow}
                  >
                    <Text style={styles.settingsRowText}>
                      How to use the app
                    </Text>
                    <Text style={styles.muted}>›</Text>
                  </Pressable>
                </View>
              ) : null}
              {activeTool === "feedback" ? (
                <View>
                  {feedbackSent ? (
                    <Text style={styles.toolCopy}>
                      Thanks. Your {feedbackKind.toLowerCase()} is saved on this
                      device.
                    </Text>
                  ) : (
                    <>
                      <Text style={styles.toolCopy}>
                        Your message stays on this device.
                      </Text>
                      <TextInput
                        accessibilityLabel={feedbackKind}
                        multiline
                        onChangeText={setFeedbackText}
                        placeholder="Write a message"
                        style={styles.feedbackInput}
                        value={feedbackText}
                      />
                      <Pressable
                        disabled={!feedbackText.trim()}
                        onPress={async () => {
                          try {
                            const saved = JSON.parse(
                              (await AsyncStorage.getItem(FEEDBACK_KEY)) ||
                                "[]",
                            );
                            saved.unshift({
                              kind: feedbackKind,
                              message: feedbackText.trim(),
                              createdAt: new Date().toISOString(),
                            });
                            await AsyncStorage.setItem(
                              FEEDBACK_KEY,
                              JSON.stringify(saved),
                            );
                            setFeedbackSent(true);
                          } catch {
                            setFeedbackSent(false);
                          }
                        }}
                        style={[
                          styles.memberSignInButton,
                          !feedbackText.trim() && styles.disabledButton,
                        ]}
                      >
                        <Text style={styles.memberSignInButtonText}>
                          Save feedback
                        </Text>
                      </Pressable>
                    </>
                  )}
                </View>
              ) : null}
            </View>
          </View>
        </Modal>
        {guideActive && !guideCompleted && (
          <HowToUseGuide
            description={guideDescription}
            onChangeStep={changeGuideStep}
            onClose={() => setGuideActive(false)}
            onComplete={() => {
              setGuideCompleted(true);
              setGuideActive(false);
            }}
            onTargetReady={markGuideTargetReady}
            isNavigating={guideState.isNavigating}
            rootRef={appRootRef}
            step={guideStep}
            totalSteps={guideState.totalSteps}
            targetKey={guideTargetKey}
            targetRef={guideTargetRef}
            title={guideTitle}
            canAdvance={guideCanAdvance}
          />
        )}
        <PhoneLoginModal
          onAuthenticated={() => {
            setAuthenticated(true);
            setLoginVisible(false);
          }}
          onClose={() => setLoginVisible(false)}
          visible={loginVisible}
        />
      </SafeAreaView>
      </ThemeContext.Provider>
    </LanguageContext.Provider>
  );
}

export default function App() {
  const [guideState, setGuideState] = useState({
    isGuideActive: false,
    currentStep: 0,
    currentRoute: "search",
    totalSteps: 4,
    isNavigating: false,
    isGuideComplete: false,
  });

  return (
    <SafeAreaProvider>
      <GuideControllerContext.Provider value={{ guideState, setGuideState }}>
        <AppContent />
      </GuideControllerContext.Provider>
    </SafeAreaProvider>
  );
}

const baseStyles = StyleSheet.create({
  safeArea: { flex: 1, backgroundColor: "#fbfcfa" },
  content: {
    width: "100%",
    maxWidth: 1120,
    alignSelf: "center",
    paddingHorizontal: 18,
    paddingTop: 8,
    paddingBottom: 24,
    gap: 16,
  },
  contentWithBottomNav: { paddingBottom: 92 },
  header: {
    minHeight: 58,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    borderBottomColor: "#e7ece8",
    borderBottomWidth: StyleSheet.hairlineWidth,
  },
  brandGroup: { flexDirection: "row", alignItems: "center", gap: 9 },
  menuButton: {
    width: 40,
    height: 40,
    alignItems: "center",
    justifyContent: "center",
    marginRight: 2,
    borderRadius: 10,
    backgroundColor: "#e8f1ec",
  },
  menuButtonText: { color: "#285d4f", fontSize: 19, fontWeight: "800" },
  brandMark: {
    width: 31,
    height: 31,
    alignItems: "center",
    justifyContent: "center",
    borderTopLeftRadius: 10,
    borderTopRightRadius: 10,
    borderBottomRightRadius: 10,
    borderBottomLeftRadius: 3,
    backgroundColor: "#357764",
  },
  brandMarkText: {
    color: "#fff",
    fontFamily: "Georgia",
    fontSize: 21,
    fontStyle: "italic",
    fontWeight: "700",
  },
  brand: {
    color: "#20342f",
    fontSize: 15,
    fontWeight: "800",
    letterSpacing: -0.3,
  },
  accountButton: {
    minHeight: 38,
    justifyContent: "center",
    paddingHorizontal: 10,
  },
  accountButtonText: { color: "#285d4f", fontSize: 12, fontWeight: "800" },
  topNavigation: {
    flexDirection: "row",
    flexWrap: "wrap",
    gap: 7,
    paddingVertical: 4,
  },
  navChip: {
    minHeight: 35,
    justifyContent: "center",
    paddingHorizontal: 12,
    borderRadius: 18,
    borderWidth: 1,
    borderColor: "#e1e9e3",
    backgroundColor: "#fff",
  },
  navChipText: { color: "#285d4f", fontSize: 11, fontWeight: "800" },
  intro: {
    minHeight: 105,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    gap: 12,
    paddingVertical: 9,
  },
  introCopy: { flex: 1, minWidth: 0 },
  eyebrow: {
    color: "#357764",
    fontSize: 10,
    fontWeight: "900",
    letterSpacing: 1.1,
  },
  eyebrowDot: { color: "#64a183", fontSize: 9 },
  title: {
    color: "#20342f",
    fontSize: 29,
    fontWeight: "700",
    letterSpacing: -1.2,
    lineHeight: 34,
    marginTop: 9,
  },
  muted: { color: "#788780", fontSize: 12, lineHeight: 18, marginTop: 4 },
  introStats: {
    flexDirection: "row",
    alignItems: "center",
    gap: 9,
    padding: 9,
    borderColor: "#e7ece8",
    borderWidth: 1,
    borderRadius: 10,
    backgroundColor: "#fff",
  },
  introStatIcon: {
    width: 30,
    height: 30,
    borderRadius: 8,
    overflow: "hidden",
    backgroundColor: "#e8f1ec",
    color: "#357764",
    fontSize: 19,
    lineHeight: 30,
    textAlign: "center",
  },
  introStatTitle: { color: "#20342f", fontSize: 11, fontWeight: "800" },
  introStatCaption: { color: "#788780", fontSize: 9, marginTop: 3 },
  hero: {
    overflow: "hidden",
    borderColor: "#e6ece7",
    borderWidth: 1,
    borderRadius: 14,
    backgroundColor: "#fff",
    paddingBottom: 14,
  },
  trackerHeading: {
    flexDirection: "row",
    alignItems: "center",
    gap: 10,
    paddingHorizontal: 15,
    paddingTop: 15,
    paddingBottom: 12,
  },
  sectionIcon: {
    width: 37,
    height: 37,
    alignItems: "center",
    justifyContent: "center",
    borderRadius: 11,
    backgroundColor: "#eaf3ed",
  },
  sectionIconText: { color: "#357764", fontSize: 19 },
  trackerHeadingCopy: { flex: 1 },
  trackerTitle: {
    color: "#20342f",
    fontSize: 16,
    fontWeight: "800",
    letterSpacing: -0.25,
  },
  trackerSubtitle: {
    color: "#788780",
    fontSize: 10,
    lineHeight: 15,
    marginTop: 4,
  },
  searchRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
    marginTop: 12,
    paddingHorizontal: 15,
  },
  input: {
    backgroundColor: "#fff",
    borderColor: "#e8ede8",
    borderRadius: 8,
    borderWidth: 1,
    color: "#34443d",
    fontSize: 13,
    minHeight: 44,
    paddingHorizontal: 11,
  },
  searchInput: { flex: 1 },
  stopSelector: { marginTop: 7, paddingHorizontal: 15 },
  stopSelectorAfterSwap: { marginTop: 0 },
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
  stopSelectValue: { flex: 1, color: "#34443d", fontSize: 13 },
  stopSelectChevron: { color: "#357764", fontSize: 19, fontWeight: "700" },
  stopUnavailable: { color: "#a56a2c", fontSize: 10, marginTop: 4 },
  modalBackdrop: {
    flex: 1,
    justifyContent: "flex-end",
    backgroundColor: "#20342f88",
  },
  modalDismiss: { flex: 1 },
  stopPicker: {
    width: "100%",
    maxWidth: 600,
    maxHeight: "84%",
    alignSelf: "center",
    borderTopLeftRadius: 18,
    borderTopRightRadius: 18,
    backgroundColor: "#fbfcfa",
    paddingHorizontal: 18,
    paddingTop: 18,
    paddingBottom: 20,
  },
  stopPickerHeading: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    paddingBottom: 12,
  },
  stopPickerTitle: { color: "#20342f", fontSize: 17, fontWeight: "800" },
  stopPickerCaption: { color: "#788780", fontSize: 11, marginTop: 4 },
  stopSearchInput: {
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
  stopSearchEmpty: {
    color: "#788780",
    fontSize: 13,
    paddingHorizontal: 8,
    paddingVertical: 18,
    textAlign: "center",
  },
  modalClose: {
    width: 36,
    height: 36,
    alignItems: "center",
    justifyContent: "center",
    borderRadius: 18,
    backgroundColor: "#e8f1ec",
  },
  modalCloseText: { color: "#285d4f", fontSize: 25, lineHeight: 28 },
  stopOption: {
    minHeight: 48,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    borderBottomColor: "#e7ece8",
    borderBottomWidth: StyleSheet.hairlineWidth,
    paddingHorizontal: 7,
  },
  stopOptionSelected: { backgroundColor: "#e8f1ec" },
  stopOptionText: { color: "#34443d", fontSize: 13 },
  stopOptionTextSelected: { color: "#285d4f", fontWeight: "800" },
  stopOptionCheck: {
    color: "#357764",
    fontSize: 16,
    fontWeight: "800",
    paddingRight: 7,
  },
  button: {
    alignItems: "center",
    backgroundColor: "#357764",
    borderRadius: 9,
    justifyContent: "center",
    minHeight: 44,
    paddingHorizontal: 14,
    marginTop: 8,
  },
  buttonText: { color: "#fff", fontSize: 14, fontWeight: "800" },
  buttonSecondary: { backgroundColor: "#e8f1ec" },
  buttonSecondaryText: { color: "#285d4f" },
  buttonDisabled: { opacity: 0.5 },
  buttonPressed: { opacity: 0.8 },
  section: { gap: 8 },
  sectionTitle: { color: "#20342f", fontSize: 15, fontWeight: "800" },
  dashboardGrid: { gap: 12 },
  dashboardGridWide: {
    flexDirection: "row",
    alignItems: "flex-start",
    gap: 14,
  },
  routePanel: {
    gap: 10,
    borderColor: "#e6ece7",
    borderWidth: 1,
    borderRadius: 14,
    backgroundColor: "#fff",
    padding: 14,
  },
  routePanelWide: { flex: 1.55 },
  routeListSide: { flex: 0.8, minWidth: 250 },
  routeListHeading: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
    marginBottom: 2,
  },
  routeListIcon: { color: "#357764", fontSize: 24 },
  routeCard: {
    alignItems: "center",
    backgroundColor: "#fff",
    borderColor: "#e6ece7",
    borderRadius: 9,
    borderWidth: 1,
    flexDirection: "row",
    gap: 10,
    minHeight: 58,
    padding: 9,
  },
  routeCardSelected: { borderColor: "#9fbea9", backgroundColor: "#f0f7f1" },
  cardPressed: { opacity: 0.8 },
  routeBadge: {
    alignItems: "center",
    backgroundColor: "#e8f1ec",
    borderRadius: 9,
    height: 34,
    justifyContent: "center",
    width: 34,
  },
  routeBadgeText: { color: "#357764", fontSize: 11, fontWeight: "900" },
  routeCopy: { flex: 1 },
  routeName: { color: "#20342f", fontSize: 12, fontWeight: "800" },
  chevron: { color: "#357764", fontSize: 24, paddingHorizontal: 5 },
  routeHeading: {
    alignItems: "center",
    flexDirection: "row",
    justifyContent: "space-between",
    gap: 8,
  },
  routeHeadingCopy: { flex: 1, minWidth: 0 },
  routeMeta: { alignItems: "flex-end", gap: 5 },
  dataBadge: {
    backgroundColor: "#eaf3ec",
    borderRadius: 20,
    paddingHorizontal: 8,
    paddingVertical: 5,
  },
  dataBadgeDemo: { backgroundColor: "#fff0dc" },
  dataBadgeText: {
    color: "#285d4f",
    fontSize: 8,
    fontWeight: "900",
    letterSpacing: 0.5,
  },
  dataBadgeTextDemo: { color: "#95622f" },
  fieldLabel: {
    color: "#20342f",
    fontSize: 12,
    fontWeight: "800",
    marginTop: 3,
  },
  progressPanel: {
    backgroundColor: "#f5f8f4",
    borderColor: "#e4eae4",
    borderRadius: 10,
    borderWidth: 1,
    paddingHorizontal: 8,
    paddingVertical: 9,
  },
  progressHeading: {
    alignItems: "baseline",
    flexDirection: "row",
    flexWrap: "wrap",
    justifyContent: "space-between",
    gap: 4,
    paddingHorizontal: 5,
    paddingBottom: 5,
  },
  progressTitle: { color: "#20342f", fontSize: 11, fontWeight: "800" },
  progressSubtitle: { color: "#788780", fontSize: 9 },
  progressStop: {
    alignItems: "stretch",
    borderColor: "transparent",
    borderRadius: 8,
    borderWidth: 1,
    flexDirection: "row",
    gap: 7,
    minHeight: 59,
    paddingHorizontal: 5,
  },
  progressStopSelected: { backgroundColor: "#fff", borderColor: "#d7e7dc" },
  progressStep: {
    alignItems: "flex-start",
    justifyContent: "center",
    width: 28,
  },
  progressStepText: {
    color: "#73827a",
    fontSize: 9,
    fontWeight: "800",
    fontVariant: ["tabular-nums"],
  },
  progressRail: {
    alignItems: "center",
    justifyContent: "center",
    position: "relative",
    width: 18,
  },
  progressConnectorTop: {
    backgroundColor: "#b9d1c0",
    bottom: "50%",
    left: 7,
    position: "absolute",
    top: 0,
    width: 3,
  },
  progressConnectorBottom: {
    backgroundColor: "#b9d1c0",
    bottom: 0,
    left: 7,
    position: "absolute",
    top: "50%",
    width: 3,
  },
  progressDot: {
    backgroundColor: "#fff",
    borderColor: "#7da38a",
    borderRadius: 7,
    borderWidth: 3,
    height: 13,
    width: 13,
    zIndex: 1,
  },
  progressDotSource: { borderColor: "#357764" },
  progressDotCurrent: {
    backgroundColor: "#357764",
    borderColor: "#fff",
    height: 14,
    width: 14,
  },
  progressBus: {
    fontSize: 14,
    left: 12,
    position: "absolute",
    top: "50%",
    transform: [{ translateY: -8 }],
    zIndex: 2,
  },
  progressCopy: { flex: 1, justifyContent: "center", minWidth: 0 },
  progressName: { color: "#20342f", fontSize: 11, fontWeight: "800" },
  progressDistance: { color: "#788780", fontSize: 9, marginTop: 3 },
  progressArrival: {
    color: "#26755e",
    fontSize: 9,
    fontWeight: "800",
    marginTop: 3,
  },
  progressStatus: {
    alignSelf: "center",
    color: "#357764",
    fontSize: 7,
    fontWeight: "900",
    textAlign: "right",
    width: 52,
  },
  emptyState: {
    backgroundColor: "#fff7f4",
    borderColor: "#f1d8d1",
    borderWidth: 1,
    borderRadius: 9,
    padding: 11,
  },
  emptyTitle: { color: "#20342f", fontSize: 11, fontWeight: "800" },
  emptyStateText: {
    color: "#788780",
    fontSize: 12,
    lineHeight: 18,
    padding: 12,
  },
  activeBusHeading: { gap: 1 },
  activeBusCard: {
    width: "100%",
    minHeight: 52,
    flexDirection: "row",
    alignItems: "center",
    gap: 9,
    borderColor: "#e6ece7",
    borderWidth: 1,
    borderRadius: 9,
    backgroundColor: "#fff",
    paddingHorizontal: 9,
    paddingVertical: 7,
  },
  activeBusCardSelected: { borderColor: "#9fbea9", backgroundColor: "#f0f7f1" },
  activeBusIcon: {
    width: 29,
    height: 29,
    borderRadius: 8,
    overflow: "hidden",
    backgroundColor: "#edf4ee",
    fontSize: 17,
    lineHeight: 29,
    textAlign: "center",
  },
  activeBusCopy: { flex: 1 },
  activeBusRegistration: { color: "#20342f", fontSize: 11, fontWeight: "800" },
  activeBusStop: { color: "#788780", fontSize: 9, marginTop: 3 },
  busSelectorMeta: { alignItems: "flex-end" },
  busSelectionLabel: { color: "#788780", fontSize: 9, fontWeight: "700" },
  busSelectionLabelSelected: { color: "#357764" },
  busStatusCard: {
    borderColor: "#dce8df",
    borderWidth: 1,
    borderRadius: 11,
    backgroundColor: "#f5faf6",
    padding: 12,
  },
  busStatusDemo: { borderColor: "#efdfc8", backgroundColor: "#fff8ef" },
  busStatusHeading: { alignItems: "center", flexDirection: "row", gap: 9 },
  busStatusIcon: {
    width: 38,
    height: 38,
    borderRadius: 11,
    overflow: "hidden",
    backgroundColor: "#e4f0e7",
    fontSize: 21,
    lineHeight: 38,
    textAlign: "center",
  },
  busStatusIdentity: { flex: 1, minWidth: 0 },
  busStatusEyebrow: {
    color: "#788780",
    fontSize: 8,
    fontWeight: "900",
    letterSpacing: 0.5,
  },
  busStatusRegistration: {
    color: "#20342f",
    fontSize: 13,
    fontWeight: "900",
    marginTop: 3,
  },
  busStatusBadge: {
    backgroundColor: "#eaf3ec",
    borderRadius: 20,
    paddingHorizontal: 8,
    paddingVertical: 6,
  },
  busStatusBadgeDemo: { backgroundColor: "#fff0dc" },
  busStatusBadgeStale: { backgroundColor: "#fff0dc" },
  busStatusBadgeText: {
    color: "#285d4f",
    fontSize: 7,
    fontWeight: "900",
    letterSpacing: 0.35,
  },
  busStatusBadgeTextDemo: { color: "#95622f" },
  busStatusBadgeTextStale: { color: "#95622f" },
  busStatusArrivalPanel: {
    borderColor: "#e8eee9",
    borderWidth: 1,
    borderRadius: 9,
    backgroundColor: "#ffffffd9",
    marginTop: 11,
    padding: 12,
  },
  busStatusArrivalLabel: { color: "#788780", fontSize: 10, fontWeight: "700" },
  busStatusArrival: {
    color: "#285d4f",
    fontSize: 23,
    fontWeight: "900",
    lineHeight: 28,
    marginTop: 3,
  },
  busStatusArrivalDemo: { color: "#95622f" },
  busStatusArrivalDetail: {
    color: "#788780",
    fontSize: 9,
    fontWeight: "700",
    marginTop: 4,
  },
  busStatusLocationRow: {
    alignItems: "center",
    flexDirection: "row",
    gap: 8,
    marginTop: 10,
  },
  busStatusLocationMarker: { color: "#357764", fontSize: 12 },
  busStatusLocationLabel: { color: "#788780", fontSize: 9, fontWeight: "700" },
  busStatusLocation: {
    color: "#20342f",
    fontSize: 11,
    fontWeight: "800",
    lineHeight: 15,
    marginTop: 2,
  },
  busStatusFooter: {
    alignItems: "center",
    flexDirection: "row",
    flexWrap: "wrap",
    justifyContent: "space-between",
    gap: 4,
    marginTop: 9,
  },
  busStatusFooterText: { color: "#788780", fontSize: 8 },
  busStatusFooterStrong: { color: "#20342f", fontWeight: "900" },
  busStatusNote: {
    color: "#95622f",
    fontSize: 8,
    lineHeight: 12,
    marginTop: 7,
  },
  bottomInfo: { gap: 8, marginTop: 2 },
  infoCard: {
    minHeight: 64,
    flexDirection: "row",
    alignItems: "center",
    gap: 10,
    borderColor: "#e7ece8",
    borderWidth: 1,
    borderRadius: 9,
    backgroundColor: "#fff",
    padding: 10,
  },
  infoIcon: {
    width: 32,
    height: 32,
    borderRadius: 9,
    overflow: "hidden",
    backgroundColor: "#e8f1ec",
    color: "#357764",
    fontSize: 17,
    fontWeight: "800",
    lineHeight: 32,
    textAlign: "center",
  },
  infoCopy: { flex: 1 },
  infoLabel: {
    color: "#788780",
    fontSize: 8,
    fontWeight: "800",
    letterSpacing: 0.6,
  },
  infoValue: {
    color: "#20342f",
    fontSize: 11,
    fontWeight: "800",
    marginTop: 3,
  },
  infoCaption: { color: "#788780", fontSize: 9, marginTop: 3 },
  panel: {
    backgroundColor: "#fff",
    borderColor: "#dce6e2",
    borderRadius: 16,
    borderWidth: 1,
    gap: 9,
    padding: 15,
  },
  loginModalBackdrop: {
    flex: 1,
    justifyContent: "center",
    backgroundColor: "#20342f88",
    padding: 18,
  },
  loginModalCard: {
    width: "100%",
    maxWidth: 440,
    alignSelf: "center",
    borderColor: "#e7ece8",
    borderWidth: 1,
    borderRadius: 16,
    backgroundColor: "#fff",
    padding: 20,
  },
  loginModalClose: {
    width: 34,
    height: 34,
    alignSelf: "flex-end",
    alignItems: "center",
    justifyContent: "center",
    borderRadius: 17,
    backgroundColor: "#e8f1ec",
  },
  loginModalCloseText: { color: "#285d4f", fontSize: 23, lineHeight: 26 },
  loginModalEyebrow: {
    color: "#357764",
    fontSize: 9,
    fontWeight: "900",
    letterSpacing: 1,
    marginTop: 4,
  },
  loginModalTitle: {
    color: "#20342f",
    fontSize: 22,
    fontWeight: "800",
    marginTop: 10,
  },
  loginModalCopy: {
    color: "#788780",
    fontSize: 12,
    lineHeight: 18,
    marginTop: 6,
    marginBottom: 16,
  },
  loginInputLabel: {
    color: "#20342f",
    fontSize: 11,
    fontWeight: "800",
    marginBottom: 6,
  },
  loginInput: {
    minHeight: 46,
    borderColor: "#e8ede8",
    borderWidth: 1,
    borderRadius: 8,
    backgroundColor: "#fff",
    color: "#34443d",
    fontSize: 14,
    paddingHorizontal: 11,
  },
  loginChangePhone: { alignSelf: "flex-start", paddingVertical: 8 },
  loginChangePhoneText: { color: "#285d4f", fontSize: 11, fontWeight: "800" },
  loginDevNote: {
    color: "#788780",
    fontSize: 10,
    lineHeight: 15,
    marginTop: 12,
  },
  errorText: {
    color: "#b33f35",
    fontSize: 13,
    fontWeight: "700",
    lineHeight: 19,
  },
  successText: { color: "#087e75", fontSize: 12, lineHeight: 17 },
  loader: { marginVertical: 5 },
  discoverSection: { gap: 9, paddingVertical: 4 },
  discoverTitle: {
    color: "#20342f",
    fontSize: 20,
    fontWeight: "700",
    letterSpacing: -0.5,
    marginBottom: 2,
  },
  discoverCard: {
    minHeight: 60,
    flexDirection: "row",
    alignItems: "center",
    gap: 10,
    borderColor: "#e7ece8",
    borderWidth: 1,
    borderRadius: 10,
    backgroundColor: "#fff",
    paddingHorizontal: 10,
    paddingVertical: 9,
  },
  discoverIcon: {
    width: 32,
    height: 32,
    borderRadius: 9,
    overflow: "hidden",
    backgroundColor: "#e8f1ec",
    color: "#357764",
    fontSize: 17,
    lineHeight: 32,
    textAlign: "center",
  },
  discoverCopy: { flex: 1 },
  discoverName: { color: "#20342f", fontSize: 11, fontWeight: "800" },
  discoverCaption: { color: "#788780", fontSize: 9, marginTop: 3 },
  comingSoon: {
    maxWidth: 75,
    color: "#a56a2c",
    fontSize: 7,
    fontWeight: "800",
    textAlign: "right",
  },
  footer: {
    color: "#8d9992",
    fontSize: 9,
    paddingTop: 10,
    textAlign: "center",
  },
  bottomNav: {
    minHeight: 67,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-around",
    borderTopColor: "#e6ece7",
    borderTopWidth: StyleSheet.hairlineWidth,
    backgroundColor: "#fff",
    paddingHorizontal: 7,
    paddingTop: 4,
    paddingBottom: 5,
  },
  bottomNavItem: {
    flex: 1,
    minWidth: 62,
    height: 58,
    alignItems: "center",
    justifyContent: "center",
    gap: 2,
    borderRadius: 12,
  },
  bottomNavIconPill: {
    minWidth: 38,
    height: 27,
    alignItems: "center",
    justifyContent: "center",
    borderRadius: 16,
  },
  bottomNavIconPillActive: { backgroundColor: "#eaf5ff" },
  bottomNavIcon: {
    color: "#64748b",
    fontSize: 18,
    lineHeight: 22,
    fontWeight: "700",
  },
  bottomNavIconActive: { color: "#1769aa" },
  bottomNavText: { color: "#64748b", fontSize: 9, fontWeight: "700" },
  bottomNavTextActive: { color: "#1769aa" },
  drawerBackdrop: {
    flex: 1,
    flexDirection: "row",
    backgroundColor: "#17211d88",
  },
  drawerScrim: { ...StyleSheet.absoluteFillObject },
  drawerPanel: {
    height: "100%",
    backgroundColor: "#fbfcfa",
    paddingHorizontal: 18,
    paddingTop: 24,
    elevation: 18,
    shadowColor: "#000",
    shadowOpacity: 0.2,
    shadowRadius: 14,
    shadowOffset: { width: 4, height: 0 },
  },
  drawerHeading: {
    minHeight: 54,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    borderBottomColor: "#e7ece8",
    borderBottomWidth: StyleSheet.hairlineWidth,
    marginBottom: 10,
    paddingBottom: 10,
  },
  drawerItem: {
    minHeight: 52,
    flexDirection: "row",
    alignItems: "center",
    gap: 12,
    borderBottomColor: "#edf0ed",
    borderBottomWidth: StyleSheet.hairlineWidth,
    paddingHorizontal: 4,
  },
  drawerItemIcon: {
    width: 28,
    color: "#357764",
    fontSize: 18,
    textAlign: "center",
  },
  drawerItemText: { color: "#20342f", fontSize: 14, fontWeight: "700" },
  swapButton: {
    alignSelf: "center",
    width: 38,
    height: 38,
    alignItems: "center",
    justifyContent: "center",
    marginTop: 7,
    marginBottom: 0,
    borderColor: "#dce6e2",
    borderWidth: 1,
    borderRadius: 19,
    backgroundColor: "#fff",
  },
  swapButtonText: { color: "#285d4f", fontSize: 20, fontWeight: "800" },
  resultsScreen: {
    gap: 12,
    padding: 14,
    borderColor: "#e6ece7",
    borderWidth: 1,
    borderRadius: 14,
    backgroundColor: "#fff",
  },
  resultsHeader: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    gap: 10,
    marginBottom: 2,
  },
  resultsTitle: {
    color: "#20342f",
    fontSize: 22,
    fontWeight: "800",
    marginTop: 4,
  },
  mapDisclosure: {
    gap: 8,
  },
  mapToggleButton: {
    alignSelf: "flex-start",
  },
  mapCard: {
    gap: 7,
    padding: 11,
    borderColor: "#e6ece7",
    borderWidth: 1,
    borderRadius: 12,
    backgroundColor: "#fff",
  },
  backButton: {
    minHeight: 42,
    alignItems: "center",
    justifyContent: "center",
    paddingHorizontal: 12,
    borderColor: "#d6e4da",
    borderWidth: 1,
    borderRadius: 9,
    backgroundColor: "#fff",
  },
  backButtonText: { color: "#285d4f", fontSize: 12, fontWeight: "800" },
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
  resultBusAction: { color: "#285d4f", fontSize: 10, fontWeight: "800" },
  routeBackButton: {
    alignSelf: "flex-start",
    minHeight: 42,
    justifyContent: "center",
    paddingHorizontal: 12,
    borderColor: "#d6e4da",
    borderWidth: 1,
    borderRadius: 9,
    backgroundColor: "#fff",
  },
  recentSearchSection: {
    gap: 8,
    padding: 14,
    borderColor: "#e6ece7",
    borderWidth: 1,
    borderRadius: 14,
    backgroundColor: "#fff",
  },
  recentSearchHeading: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    gap: 8,
    marginBottom: 2,
  },
  recentSearchCount: {
    minWidth: 28,
    borderRadius: 16,
    backgroundColor: "#e8f1ec",
    color: "#285d4f",
    fontSize: 11,
    fontWeight: "800",
    overflow: "hidden",
    paddingHorizontal: 8,
    paddingVertical: 5,
    textAlign: "center",
  },
  recentSearchRow: {
    minHeight: 54,
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
    borderColor: "#e6ece7",
    borderWidth: 1,
    borderRadius: 9,
    backgroundColor: "#fbfdfb",
    paddingHorizontal: 10,
  },
  recentSearchOpen: { flex: 1, justifyContent: "center", minHeight: 48 },
  recentSearchRoute: { color: "#20342f", fontSize: 12, fontWeight: "800" },
  recentSearchQuery: { color: "#788780", fontSize: 10, marginTop: 3 },
  recentSearchDelete: {
    minHeight: 40,
    justifyContent: "center",
    paddingHorizontal: 8,
  },
  recentSearchDeleteText: { color: "#9a5144", fontSize: 11, fontWeight: "800" },
  bottomTools: { gap: 10, paddingTop: 4 },
  toolGrid: { flexDirection: "row", flexWrap: "wrap", gap: 10 },
  toolCard: {
    flexGrow: 1,
    flexBasis: 145,
    minHeight: 120,
    borderRadius: 13,
    borderColor: "#e6ece7",
    borderWidth: 1,
    backgroundColor: "#fff",
    padding: 13,
  },
  toolIcon: {
    width: 29,
    height: 29,
    overflow: "hidden",
    borderRadius: 9,
    backgroundColor: "#eaf3ed",
    color: "#357764",
    fontSize: 18,
    lineHeight: 29,
    textAlign: "center",
    fontWeight: "800",
  },
  toolTitle: {
    color: "#20342f",
    fontSize: 12,
    fontWeight: "800",
    marginTop: 9,
  },
  toolCopy: { color: "#788780", fontSize: 12, lineHeight: 18, marginTop: 8 },
  toolModalBackdrop: {
    flex: 1,
    justifyContent: "center",
    backgroundColor: "#20342f88",
    padding: 16,
  },
  toolModalCard: {
    width: "100%",
    maxWidth: 560,
    maxHeight: "90%",
    alignSelf: "center",
    overflow: "hidden",
    borderRadius: 16,
    backgroundColor: "#fff",
    padding: 17,
  },
  phrasebookModalCard: { height: "90%" },
  toolModalHeader: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    gap: 12,
    paddingBottom: 10,
  },
  toolModalTitle: {
    flex: 1,
    color: "#20342f",
    fontSize: 18,
    fontWeight: "800",
  },
  settingsOptions: { gap: 8 },
  settingsRow: {
    minHeight: 48,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    gap: 8,
    borderBottomColor: "#edf0ed",
    borderBottomWidth: StyleSheet.hairlineWidth,
  },
  settingsRowText: { color: "#20342f", fontSize: 13, fontWeight: "700" },
  feedbackInput: {
    minHeight: 120,
    textAlignVertical: "top",
    borderColor: "#e6ece7",
    borderWidth: 1,
    borderRadius: 10,
    color: "#20342f",
    padding: 12,
    marginTop: 12,
  },
  disabledButton: { opacity: 0.5 },
  memberSignInButton: {
    minHeight: 44,
    alignItems: "center",
    justifyContent: "center",
    borderRadius: 9,
    backgroundColor: "#357764",
    paddingHorizontal: 14,
  },
  memberSignInButtonText: { color: "#fff", fontSize: 13, fontWeight: "800" },
  crowdPill: {
    alignSelf: "flex-start",
    borderRadius: 20,
    backgroundColor: "#eaf4ed",
    marginTop: 8,
    paddingHorizontal: 10,
    paddingVertical: 4,
  },
  crowdPillYellow: { backgroundColor: "#fff4df" },
  crowdPillOrange: { backgroundColor: "#fff0dc" },
  crowdPillRed: { backgroundColor: "#fdecea" },
  crowdPillText: { color: "#1f6b43", fontSize: 10, fontWeight: "800" },
  crowdPillTextYellow: { color: "#8c5a18" },
  crowdPillTextOrange: { color: "#ad681e" },
  crowdPillTextRed: { color: "#a53024" },
});

const styles = baseStyles;
