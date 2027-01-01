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
import { colors, darkColorTokens } from "./theme/colors";
import {
  getRecentStops,
  getStopSuggestions,
} from "./utils/stopSearch";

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

function ThemedView({ style, ...props }) {
  const dark = useContext(ThemeContext);
  return (
    <NativeView
      {...props}
      style={themeStyle(style, dark)}
    />
  );
}

function ThemedPressable({ style, ...props }) {
  const dark = useContext(ThemeContext);
  const language = useContext(LanguageContext);
  const themed =
    typeof style === "function"
      ? (state) => themeStyle(style(state), dark)
      : themeStyle(style, dark);
  return (
    <NativePressable
      {...props}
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

async function fetchMatchingRoutes(originStopId, destinationStopId, signal) {
  const params = new URLSearchParams();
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
          <View style={styles.loginBrandGroup}>
            <View style={styles.loginBrandMark}>
              <Text style={styles.loginBrandMarkText}>s</Text>
            </View>
            <Text style={styles.loginBrandName}>Swaym Yatri</Text>
          </View>
          <Text style={styles.loginModalTitle}>
            {step === "phone" ? "Sign In" : "Enter your code"}
          </Text>
          {step === "code" ? (
            <Text style={styles.loginModalCopy}>
              Code expires in {secondsLeft}s.
            </Text>
          ) : null}

          {step === "phone" ? (
            <>
              <Text style={styles.loginInputLabel}>Phone number</Text>
              <TextInput
                autoComplete="tel"
                autoFocus
                keyboardType="phone-pad"
                onChangeText={setPhoneNumber}
                placeholder="+919876543210"
                placeholderTextColor={colors.placeholder}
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
                placeholderTextColor={colors.placeholder}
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
          <View style={styles.loginGuestDivider}>
            <View style={styles.loginDividerLine} />
            <Text style={styles.loginDividerText}>or</Text>
            <View style={styles.loginDividerLine} />
          </View>
          <Pressable onPress={reset} style={styles.guestButton}>
            <Text style={styles.guestButtonText}>Continue as Guest</Text>
          </Pressable>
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
  style,
}) {
  return (
    <Pressable
      accessibilityRole="button"
      disabled={disabled}
      onPress={onPress}
      style={({ pressed }) => [
        styles.button,
        secondary && styles.buttonSecondary,
        disabled && styles.buttonDisabled,
        style,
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
  recentStopIds,
}) {
  const [expanded, setExpanded] = useState(false);
  const [stopSearch, setStopSearch] = useState("");
  const stopSearchInputRef = useRef(null);
  const selectedStop = stops.find((stop) => stop?.stop_id === value);
  const recentStops = getRecentStops(stops, value, recentStopIds);
  const matchingStops = stopSearch.trim()
    ? getStopSuggestions(stops, stopSearch, 4)
    : recentStops.slice(0, 4);
  useEffect(() => {
    if (!expanded) return undefined;
    const focusTimer = setTimeout(
      () => stopSearchInputRef.current?.focus(),
      120,
    );
    return () => clearTimeout(focusTimer);
  }, [expanded]);
  const openSelector = () => {
    if (!stops.length) {
      onRetry();
      return;
    }
    setStopSearch("");
    setExpanded(true);
  };
  const selectStop = (stopId) => {
    onChange(stopId);
    setExpanded(false);
    setStopSearch("");
  };

  return (
    <View style={[styles.stopSelector, containerStyle]}>
      <Text style={styles.fieldLabel}>{label}</Text>
      {expanded ? (
        <View style={[styles.stopSelectButton, styles.stopSearchField]}>
          <TextInput
            accessibilityLabel={`Search ${label.toLowerCase()} stop`}
            autoCapitalize="words"
            onChangeText={setStopSearch}
            placeholder="Type a stop name"
            placeholderTextColor={colors.placeholder}
            ref={stopSearchInputRef}
            returnKeyType="search"
            style={styles.stopSearchInput}
            value={stopSearch}
          />
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="Close stop suggestions"
            hitSlop={8}
            onPress={() => {
              setExpanded(false);
              setStopSearch("");
            }}
          >
            <Text style={styles.stopSearchClose}>×</Text>
          </Pressable>
        </View>
      ) : (
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={`${label}: ${selectedStop?.stop_name || "Any stop"}. Tap to choose stops.`}
          accessibilityState={{ expanded: false }}
          disabled={loading && !stops.length}
          onPress={openSelector}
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
      )}
      {expanded && (
        <View style={styles.stopInlinePicker}>
          <Pressable
            accessibilityRole="button"
            accessibilityState={{ selected: !value }}
            onPress={() => selectStop("")}
            style={[styles.stopOption, !value && styles.stopOptionSelected]}
          >
            <Text
              style={[
                styles.stopOptionText,
                !value && styles.stopOptionTextSelected,
              ]}
            >
              Any stop
            </Text>
            {!value ? (
              <Text style={styles.stopOptionCheck}>✓</Text>
            ) : null}
          </Pressable>
          {matchingStops.length > 0 ? (
            <Text style={styles.stopSuggestionHeading}>
              {stopSearch.trim() ? "Suggestions" : "Recent stops"}
            </Text>
          ) : null}
          {matchingStops.map((stop) => (
            <Pressable
              accessibilityRole="button"
              accessibilityState={{ selected: stop.stop_id === value }}
              key={stop.stop_id}
              onPress={() => selectStop(stop.stop_id)}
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
          ))}
          {matchingStops.length === 0 && stopSearch.trim() ? (
            <Text style={styles.stopSearchEmpty}>
              No stops match “{stopSearch.trim()}”.
            </Text>
          ) : null}
        </View>
      )}
      {!stops.length && !loading && (
        <Text style={styles.stopUnavailable}>Stops unavailable.</Text>
      )}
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
  const { width: windowWidth } = useWindowDimensions();
  const systemColorScheme = useColorScheme();
  const contentRef = useRef(null);
  const drawerWidth = Math.min(windowWidth * 0.84, 340);
  const [drawerOffset] = useState(() => new Animated.Value(-drawerWidth));
  const [routes, setRoutes] = useState([]);
  const [stops, setStops] = useState([]);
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
  const [guideVisible, setGuideVisible] = useState(false);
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
  const recentStopIds = useMemo(
    () =>
      [...new Set(
        recentSearches.flatMap((search) => [
          search.originStopId,
          search.destinationStopId,
        ]),
      )]
        .filter(Boolean)
        .slice(0, 4),
    [recentSearches],
  );
  const searchRequestRef = useRef(0);
  const searchAbortRef = useRef(null);
  const searchResultsRef = useRef(searchResults);
  const searchCriteriaRef = useRef(null);
  useEffect(() => {
    searchResultsRef.current = searchResults;
  }, [searchResults]);
  const setScreen = useCallback(
    (nextScreen) => {
      const resolvedScreen =
        typeof nextScreen === "function" ? nextScreen(screen) : nextScreen;
      if (resolvedScreen === screen) return;
      setScreenState(resolvedScreen);
    },
    [screen],
  );
  const isDarkTheme =
    theme === "dark" || (theme === "system" && systemColorScheme === "dark");

  const openGuide = () => {
    setDrawerVisible(false);
    setActiveTool("");
    setGuideVisible(true);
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
  }, [screen, setScreen]);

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
  }, [screen, setScreen]);

  const loadRoutes = useCallback(
    async (originId = "", destinationId = "") => {
      setLoadingRoutes(true);
      setApiError("");
      try {
        const matchingRoutes = await fetchMatchingRoutes(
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
  const segmentFare =
    boardingStop && targetEndStop
      ? routeDetail?.fares?.find(
          (item) =>
            item.from_stop_id === boardingStop.stop_id &&
            item.to_stop_id === targetEndStop.stop_id,
        ) || null
      : null;
  const activeRoutesPreview = routes.filter(
    (item) => item.active_bus_count > 0,
  );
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
      search.originStopId,
      search.destinationStopId,
    ]);
    const entry = {
      originStopId: search.originStopId,
      destinationStopId: search.destinationStopId,
      searchId,
    };
    const next = [
      entry,
      ...recentSearches.filter(
        (item) =>
          item.originStopId !== entry.originStopId ||
          item.destinationStopId !== entry.destinationStopId,
      ),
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
      originStopId: search.originStopId || "",
      destinationStopId: search.destinationStopId || "",
      routeId: "",
    };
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
    const search = { originStopId, destinationStopId };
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
      <SafeAreaView style={themeStyle(styles.safeArea, isDarkTheme)}>
        <StatusBar
          barStyle={Platform.OS === "android" ? "light-content" : "dark-content"}
          backgroundColor={colors.primary}
        />
        <ScrollView
          ref={contentRef}
          contentContainerStyle={[
            styles.content,
            Platform.OS === "android" &&
              screen === "search" &&
              styles.contentWithBottomNav,
          ]}
          keyboardShouldPersistTaps="handled"
        >
          <View style={[styles.header, screen !== "search" && styles.innerHeader]}>
            {screen === "search" ? (
              <View style={styles.brandGroup}>
                <View style={[styles.brandMark, styles.headerBrandMark]}>
                  <Text
                    style={[styles.brandMarkText, styles.headerBrandMarkText]}
                  >
                    s
                  </Text>
                </View>
                <Text style={[styles.brand, styles.headerBrand]}>
                  Swaym Yatri
                </Text>
              </View>
            ) : (
              <View style={styles.screenHeaderGroup}>
                <Pressable
                  accessibilityRole="button"
                  accessibilityLabel={
                    screen === "results" ? "Back to search" : "Back to results"
                  }
                  onPress={() =>
                    setScreen(screen === "results" ? "search" : "results")
                  }
                  style={styles.screenHeaderBack}
                >
                  <Text style={styles.screenHeaderBackText}>‹</Text>
                </Pressable>
                <Text numberOfLines={1} style={styles.screenHeaderTitle}>
                  {screen === "results"
                    ? "Search Results"
                    : selectedRoute?.route_name || "Route"}
                </Text>
              </View>
            )}
            {screen === "search" && Platform.OS === "android" && (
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

          {Platform.OS !== "android" && screen === "search" && (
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
              <Text style={styles.searchPageTitle}>Find Your Bus</Text>
              <View style={styles.hero}>
                <StopSelector
                  label="From"
                  stops={stops}
                  value={originStopId}
                  onChange={setOriginStopId}
                  loading={loadingStops}
                  onRetry={loadStops}
                  recentStopIds={recentStopIds}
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
                  recentStopIds={recentStopIds}
                />
                <View style={styles.searchRow}>
                  <Button
                    style={styles.searchButton}
                    disabled={
                      loadingRoutes ||
                      Boolean(originStopId) !== Boolean(destinationStopId)
                    }
                    onPress={searchRoutes}
                  >
                    Find buses
                  </Button>
                </View>
              </View>

              {recentSearches.length > 0 || recentSearchError ? (
                <View style={styles.recentSearchSection}>
                  <View style={styles.recentSearchHeading}>
                    <View>
                      <Text style={styles.sectionTitle}>Recent searches</Text>
                    </View>
                    <Text style={styles.recentSearchCount}>
                      {recentSearches.length}
                    </Text>
                  </View>
                  {recentSearches.map((search) => {
                    const from =
                      stops.find(
                        (stop) => stop.stop_id === search.originStopId,
                      )?.stop_name || "Any starting stop";
                    const to =
                      stops.find(
                        (stop) => stop.stop_id === search.destinationStopId,
                      )?.stop_name || "Any destination";
                    return (
                      <View
                        key={search.searchId}
                        style={styles.recentSearchRow}
                      >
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
                </View>
              ) : null}

              <View style={styles.recentSearchSection}>
                <View style={styles.recentSearchHeading}>
                  <View>
                    <Text style={styles.sectionTitle}>Active Routes</Text>
                  </View>
                  <Text style={styles.recentSearchCount}>
                    {totalActiveNetworkBuses}
                  </Text>
                </View>
                {activeRoutesPreview.map((route) => (
                  <Pressable
                    accessibilityRole="button"
                    key={route.route_id}
                    onPress={() => openActiveRoute(route)}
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
                    No active buses.
                  </Text>
                ) : null}
              </View>
            </>
          )}

          {screen === "results" && (
            <View style={styles.resultsScreen}>
              <View
                style={styles.resultsHeader}
              >
                <View style={styles.introCopy}>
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
                  color={isDarkTheme ? colors.dark.accentStrong : colors.accentStrong}
                />
              ) : null}
              {!loadingSearch && searchResults.length === 0 && !apiError ? (
                <Text style={styles.emptyStateText}>
                  No matching routes.
                </Text>
              ) : null}
              {searchResults.map(
                ({ route, buses: routeBuses, error: busError }, index) => (
                  <View
                    key={route.route_id}
                    style={styles.resultRouteCard}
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
                        No active buses.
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
                          {selectedRoute.stop_count} stops
                        </Text>
                        <Text style={styles.muted}>
                          {translateText(
                            `${buses.length} active ${buses.length === 1 ? "bus" : "buses"} running`,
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
                    {loadingRoute ? (
                      <ActivityIndicator
                        color={isDarkTheme ? colors.dark.accentStrong : colors.success}
                      />
                    ) : null}
                    {routeDetail && (
                      <>
                        <Text style={styles.fieldLabel}>
                          Your trip: {boardingStop?.stop_name || "Start"} →{" "}
                          {targetEndStop?.stop_name || "Destination"}
                        </Text>
                        <View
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
                          </View>
                        )}
                        {buses.length > 0 && (
                          <View style={styles.activeBusHeading}>
                            <Text style={styles.fieldLabel}>
                              {buses.length > 1
                                ? "All active buses on this route"
                                : "Active bus on this route"}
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
                            color={isDarkTheme ? colors.dark.accentStrong : colors.accentStrong}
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
                            </View>
                          </View>
                        </View>
                      </>
                    )}
                  </View>
                )}
              </View>

              <View style={styles.discoverSection}>
                <View style={styles.discoverCard}>
                  <Text style={styles.discoverIcon}>₹</Text>
                  <View style={styles.discoverCopy}>
                    <Text style={styles.discoverName}>
                      {segmentFare
                        ? `Standard trip fare: ₹${Number(segmentFare.fare).toFixed(2)}`
                        : routeDetail?.fare_rule
                          ? `Base fare ₹${routeDetail.fare_rule.base_fare} + ₹${routeDetail.fare_rule.per_km_rate}/km`
                          : "Fare unavailable"}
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
                  </View>
                </View>
              </View>
            </>
          )}

          {screen === "search" && Platform.OS !== "android" && (
            <View style={styles.bottomTools}>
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
                </Pressable>
              </View>
            </View>
          )}

        </ScrollView>
        {Platform.OS === "android" && screen === "search" && (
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
                  style={[styles.drawerItem, styles.drawerItemActive]}
                >
                  <Text style={styles.drawerItemIcon}>↗</Text>
                  <Text
                    style={[styles.drawerItemText, styles.drawerItemTextActive]}
                  >
                    Track route
                  </Text>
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
                  style={[styles.modalClose, styles.primaryModalClose]}
                >
                  <Text
                    style={[
                      styles.modalCloseText,
                      styles.primaryModalCloseText,
                    ]}
                  >
                    ×
                  </Text>
                </Pressable>
              </View>
              {activeTool === "theme" ? (
                <View style={styles.settingsOptions}>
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
        <HowToUseGuide
          visible={guideVisible}
          onClose={() => setGuideVisible(false)}
        />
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
  return (
    <SafeAreaProvider>
      <AppContent />
    </SafeAreaProvider>
  );
}

const baseStyles = StyleSheet.create({
  safeArea: { flex: 1, backgroundColor: colors.page },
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
    minHeight: 56,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    marginHorizontal: -18,
    marginTop: -8,
    paddingHorizontal: 18,
    backgroundColor: colors.primary,
  },
  innerHeader: { justifyContent: "flex-start" },
  brandGroup: { flexDirection: "row", alignItems: "center", gap: 9 },
  screenHeaderGroup: {
    flexDirection: "row",
    alignItems: "center",
    gap: 12,
    minWidth: 0,
  },
  screenHeaderBack: {
    width: 36,
    height: 36,
    alignItems: "center",
    justifyContent: "center",
    borderRadius: 18,
    backgroundColor: colors.primaryDark,
  },
  screenHeaderBackText: { color: colors.white, fontSize: 30, lineHeight: 34 },
  screenHeaderTitle: {
    flexShrink: 1,
    color: colors.white,
    fontSize: 17,
    fontWeight: "800",
  },
  menuButton: {
    width: 40,
    height: 40,
    alignItems: "center",
    justifyContent: "center",
    marginRight: 2,
    borderRadius: 10,
    backgroundColor: colors.primaryDark,
  },
  menuButtonText: { color: colors.white, fontSize: 19, fontWeight: "800" },
  brandMark: {
    width: 31,
    height: 31,
    alignItems: "center",
    justifyContent: "center",
    borderTopLeftRadius: 10,
    borderTopRightRadius: 10,
    borderBottomRightRadius: 10,
    borderBottomLeftRadius: 3,
    backgroundColor: colors.primary,
  },
  brandMarkText: {
    color: colors.white,
    fontFamily: "Georgia",
    fontSize: 21,
    fontStyle: "italic",
    fontWeight: "700",
  },
  headerBrandMark: { backgroundColor: colors.primaryDark },
  headerBrandMarkText: { color: colors.white },
  brand: {
    color: colors.textPrimary,
    fontSize: 15,
    fontWeight: "800",
    letterSpacing: -0.3,
  },
  headerBrand: { color: colors.white },
  accountButton: {
    minHeight: 38,
    justifyContent: "center",
    paddingHorizontal: 10,
  },
  accountButtonText: { color: colors.accent, fontSize: 12, fontWeight: "800" },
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
    borderColor: colors.borderSubtle,
    backgroundColor: colors.white,
  },
  navChipText: { color: colors.accent, fontSize: 11, fontWeight: "800" },
  muted: { color: colors.textSubtle, fontSize: 12, lineHeight: 18, marginTop: 4 },
  searchPageTitle: {
    color: colors.textPrimary,
    fontSize: 20,
    fontWeight: "800",
    marginTop: 1,
  },
  hero: {
    overflow: "hidden",
    borderColor: colors.border,
    borderWidth: 1,
    borderRadius: 14,
    backgroundColor: colors.white,
    paddingBottom: 14,
  },
  searchRow: {
    marginTop: 12,
    paddingHorizontal: 15,
  },
  input: {
    backgroundColor: colors.white,
    borderColor: colors.borderMuted,
    borderRadius: 8,
    borderWidth: 1,
    color: colors.textSecondary,
    fontSize: 13,
    minHeight: 44,
    paddingHorizontal: 11,
  },
  searchButton: { width: "100%" },
  stopSelector: { marginTop: 7, paddingHorizontal: 15 },
  stopSelectorAfterSwap: { marginTop: 0 },
  stopSelectButton: {
    minHeight: 44,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    gap: 8,
    borderColor: colors.borderMuted,
    borderWidth: 1,
    borderRadius: 8,
    backgroundColor: colors.white,
    paddingHorizontal: 11,
  },
  stopSearchField: { borderColor: colors.accentStrong },
  stopSelectValue: { flex: 1, color: colors.textSecondary, fontSize: 13 },
  stopSelectChevron: { color: colors.accentStrong, fontSize: 19, fontWeight: "700" },
  stopSearchClose: {
    color: colors.textSubtle,
    fontSize: 21,
    lineHeight: 24,
    paddingLeft: 8,
  },
  stopUnavailable: { color: colors.warning, fontSize: 10, marginTop: 4 },
  stopInlinePicker: {
    marginTop: 6,
    padding: 8,
    borderColor: colors.borderMuted,
    borderWidth: 1,
    borderRadius: 10,
    backgroundColor: colors.page,
  },
  stopSuggestionHeading: {
    color: colors.textSubtle,
    fontSize: 10,
    fontWeight: "800",
    paddingHorizontal: 7,
    paddingTop: 10,
    paddingBottom: 4,
  },
  stopSearchInput: {
    flex: 1,
    minHeight: 42,
    color: colors.textSecondary,
    fontSize: 13,
    paddingHorizontal: 0,
  },
  stopSearchEmpty: {
    color: colors.textSubtle,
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
    backgroundColor: colors.surfaceGreenSoft,
  },
  modalCloseText: { color: colors.accent, fontSize: 25, lineHeight: 28 },
  stopOption: {
    minHeight: 48,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    borderBottomColor: colors.borderSoft,
    borderBottomWidth: StyleSheet.hairlineWidth,
    paddingHorizontal: 7,
  },
  stopOptionSelected: { backgroundColor: colors.surfaceGreenSoft },
  stopOptionText: { color: colors.textSecondary, fontSize: 13 },
  stopOptionTextSelected: { color: colors.accent, fontWeight: "800" },
  stopOptionCheck: {
    color: colors.accentStrong,
    fontSize: 16,
    fontWeight: "800",
    paddingRight: 7,
  },
  button: {
    alignItems: "center",
    backgroundColor: colors.primary,
    borderRadius: 9,
    justifyContent: "center",
    minHeight: 44,
    paddingHorizontal: 14,
    marginTop: 8,
  },
  buttonText: { color: colors.white, fontSize: 14, fontWeight: "800" },
  buttonSecondary: { backgroundColor: colors.surfaceGreenSoft },
  buttonSecondaryText: { color: colors.accent },
  buttonDisabled: { opacity: 0.5 },
  buttonPressed: { opacity: 0.8 },
  section: { gap: 8 },
  sectionTitle: { color: colors.textPrimary, fontSize: 15, fontWeight: "800" },
  dashboardGrid: { gap: 12 },
  dashboardGridWide: {
    flexDirection: "row",
    alignItems: "flex-start",
    gap: 14,
  },
  routePanel: {
    gap: 10,
    borderColor: colors.border,
    borderWidth: 1,
    borderRadius: 14,
    backgroundColor: colors.white,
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
  routeListIcon: { color: colors.accentStrong, fontSize: 24 },
  routeCard: {
    alignItems: "center",
    backgroundColor: colors.white,
    borderColor: colors.border,
    borderRadius: 9,
    borderWidth: 1,
    flexDirection: "row",
    gap: 10,
    minHeight: 58,
    padding: 9,
  },
  routeCardSelected: { borderColor: colors.borderSelected, backgroundColor: colors.surfaceGreenSelected },
  cardPressed: { opacity: 0.8 },
  routeBadge: {
    alignItems: "center",
    backgroundColor: colors.surfaceGreenSoft,
    borderRadius: 9,
    height: 34,
    justifyContent: "center",
    width: 34,
  },
  routeBadgeText: { color: colors.accentStrong, fontSize: 11, fontWeight: "900" },
  routeCopy: { flex: 1 },
  routeName: { color: colors.textPrimary, fontSize: 12, fontWeight: "800" },
  chevron: { color: colors.accentStrong, fontSize: 24, paddingHorizontal: 5 },
  routeHeading: {
    alignItems: "center",
    flexDirection: "row",
    justifyContent: "space-between",
    gap: 8,
  },
  routeHeadingCopy: { flex: 1, minWidth: 0 },
  routeMeta: { alignItems: "flex-end", gap: 5 },
  dataBadge: {
    backgroundColor: colors.surfaceGreenAlt,
    borderRadius: 20,
    paddingHorizontal: 8,
    paddingVertical: 5,
  },
  dataBadgeDemo: { backgroundColor: colors.warningBackground },
  dataBadgeText: {
    color: colors.accent,
    fontSize: 8,
    fontWeight: "900",
    letterSpacing: 0.5,
  },
  dataBadgeTextDemo: { color: colors.warningText },
  fieldLabel: {
    color: colors.textPrimary,
    fontSize: 12,
    fontWeight: "800",
    marginTop: 3,
  },
  progressPanel: {
    backgroundColor: colors.surfaceNeutral,
    borderColor: colors.borderQuiet,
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
  progressTitle: { color: colors.textPrimary, fontSize: 11, fontWeight: "800" },
  progressStop: {
    alignItems: "stretch",
    borderColor: colors.transparent,
    borderRadius: 8,
    borderWidth: 1,
    flexDirection: "row",
    gap: 7,
    minHeight: 59,
    paddingHorizontal: 5,
  },
  progressStopSelected: { backgroundColor: colors.white, borderColor: colors.borderSelectedSoft },
  progressStep: {
    alignItems: "flex-start",
    justifyContent: "center",
    width: 28,
  },
  progressStepText: {
    color: colors.textDisabled,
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
    backgroundColor: colors.lineGreen,
    bottom: "50%",
    left: 7,
    position: "absolute",
    top: 0,
    width: 3,
  },
  progressConnectorBottom: {
    backgroundColor: colors.lineGreen,
    bottom: 0,
    left: 7,
    position: "absolute",
    top: "50%",
    width: 3,
  },
  progressDot: {
    backgroundColor: colors.white,
    borderColor: colors.outlineGreen,
    borderRadius: 7,
    borderWidth: 3,
    height: 13,
    width: 13,
    zIndex: 1,
  },
  progressDotSource: { borderColor: colors.accentStrong },
  progressDotCurrent: {
    backgroundColor: colors.accentStrong,
    borderColor: colors.white,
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
  progressName: { color: colors.textPrimary, fontSize: 11, fontWeight: "800" },
  progressDistance: { color: colors.textSubtle, fontSize: 9, marginTop: 3 },
  progressArrival: {
    color: colors.accentMuted,
    fontSize: 9,
    fontWeight: "800",
    marginTop: 3,
  },
  progressStatus: {
    alignSelf: "center",
    color: colors.accentStrong,
    fontSize: 7,
    fontWeight: "900",
    textAlign: "right",
    width: 52,
  },
  emptyState: {
    backgroundColor: colors.dangerGuideBackground,
    borderColor: colors.dangerBorder,
    borderWidth: 1,
    borderRadius: 9,
    padding: 11,
  },
  emptyTitle: { color: colors.textPrimary, fontSize: 11, fontWeight: "800" },
  emptyStateText: {
    color: colors.textSubtle,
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
    borderColor: colors.border,
    borderWidth: 1,
    borderRadius: 9,
    backgroundColor: colors.white,
    paddingHorizontal: 9,
    paddingVertical: 7,
  },
  activeBusCardSelected: { borderColor: colors.borderSelected, backgroundColor: colors.surfaceGreenSelected },
  activeBusIcon: {
    width: 29,
    height: 29,
    borderRadius: 8,
    overflow: "hidden",
    backgroundColor: colors.surfaceGreenPaler,
    fontSize: 17,
    lineHeight: 29,
    textAlign: "center",
  },
  activeBusCopy: { flex: 1 },
  activeBusRegistration: { color: colors.textPrimary, fontSize: 11, fontWeight: "800" },
  activeBusStop: { color: colors.textSubtle, fontSize: 9, marginTop: 3 },
  busSelectorMeta: { alignItems: "flex-end" },
  busSelectionLabel: { color: colors.textSubtle, fontSize: 9, fontWeight: "700" },
  busSelectionLabelSelected: { color: colors.accentStrong },
  busStatusCard: {
    borderColor: colors.borderGreenSoft,
    borderWidth: 1,
    borderRadius: 11,
    backgroundColor: colors.cardGreen,
    padding: 12,
  },
  busStatusDemo: { borderColor: colors.warningBorder, backgroundColor: colors.warningPale },
  busStatusHeading: { alignItems: "center", flexDirection: "row", gap: 9 },
  busStatusIcon: {
    width: 38,
    height: 38,
    borderRadius: 11,
    overflow: "hidden",
    backgroundColor: colors.surfaceGreenPale,
    fontSize: 21,
    lineHeight: 38,
    textAlign: "center",
  },
  busStatusIdentity: { flex: 1, minWidth: 0 },
  busStatusEyebrow: {
    color: colors.textSubtle,
    fontSize: 8,
    fontWeight: "900",
    letterSpacing: 0.5,
  },
  busStatusRegistration: {
    color: colors.textPrimary,
    fontSize: 13,
    fontWeight: "900",
    marginTop: 3,
  },
  busStatusBadge: {
    backgroundColor: colors.surfaceGreenAlt,
    borderRadius: 20,
    paddingHorizontal: 8,
    paddingVertical: 6,
  },
  busStatusBadgeDemo: { backgroundColor: colors.warningBackground },
  busStatusBadgeStale: { backgroundColor: colors.warningBackground },
  busStatusBadgeText: {
    color: colors.accent,
    fontSize: 7,
    fontWeight: "900",
    letterSpacing: 0.35,
  },
  busStatusBadgeTextDemo: { color: colors.warningText },
  busStatusBadgeTextStale: { color: colors.warningText },
  busStatusArrivalPanel: {
    borderColor: colors.borderGreenPale,
    borderWidth: 1,
    borderRadius: 9,
    backgroundColor: colors.whiteGlass,
    marginTop: 11,
    padding: 12,
  },
  busStatusArrivalLabel: { color: colors.textSubtle, fontSize: 10, fontWeight: "700" },
  busStatusArrival: {
    color: colors.accent,
    fontSize: 23,
    fontWeight: "900",
    lineHeight: 28,
    marginTop: 3,
  },
  busStatusArrivalDemo: { color: colors.warningText },
  busStatusArrivalDetail: {
    color: colors.textSubtle,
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
  busStatusLocationMarker: { color: colors.accentStrong, fontSize: 12 },
  busStatusLocationLabel: { color: colors.textSubtle, fontSize: 9, fontWeight: "700" },
  busStatusLocation: {
    color: colors.textPrimary,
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
  busStatusFooterText: { color: colors.textSubtle, fontSize: 8 },
  busStatusFooterStrong: { color: colors.textPrimary, fontWeight: "900" },
  busStatusNote: {
    color: colors.warningText,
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
    borderColor: colors.borderSoft,
    borderWidth: 1,
    borderRadius: 9,
    backgroundColor: colors.white,
    padding: 10,
  },
  infoIcon: {
    width: 32,
    height: 32,
    borderRadius: 9,
    overflow: "hidden",
    backgroundColor: colors.surfaceGreenSoft,
    color: colors.accentStrong,
    fontSize: 17,
    fontWeight: "800",
    lineHeight: 32,
    textAlign: "center",
  },
  infoCopy: { flex: 1 },
  infoLabel: {
    color: colors.textSubtle,
    fontSize: 8,
    fontWeight: "800",
    letterSpacing: 0.6,
  },
  infoValue: {
    color: colors.textPrimary,
    fontSize: 11,
    fontWeight: "800",
    marginTop: 3,
  },
  panel: {
    backgroundColor: colors.white,
    borderColor: colors.borderStrong,
    borderRadius: 16,
    borderWidth: 1,
    gap: 9,
    padding: 15,
  },
  loginModalBackdrop: {
    flex: 1,
    justifyContent: "center",
    backgroundColor: colors.darkOverlay,
    padding: 18,
  },
  loginModalCard: {
    width: "100%",
    maxWidth: 440,
    alignSelf: "center",
    borderColor: colors.borderSoft,
    borderWidth: 1,
    borderRadius: 16,
    backgroundColor: colors.white,
    padding: 20,
  },
  loginModalClose: {
    width: 34,
    height: 34,
    alignSelf: "flex-end",
    alignItems: "center",
    justifyContent: "center",
    borderRadius: 17,
    backgroundColor: colors.surfaceGreenSoft,
  },
  loginModalCloseText: { color: colors.accent, fontSize: 23, lineHeight: 26 },
  loginBrandGroup: {
    alignItems: "center",
    gap: 7,
    marginTop: -4,
    marginBottom: 15,
  },
  loginBrandMark: {
    width: 52,
    height: 52,
    alignItems: "center",
    justifyContent: "center",
    borderRadius: 16,
    backgroundColor: colors.primary,
  },
  loginBrandMarkText: {
    color: colors.white,
    fontFamily: "Georgia",
    fontSize: 37,
    fontStyle: "italic",
    fontWeight: "700",
  },
  loginBrandName: { color: colors.textPrimary, fontSize: 20, fontWeight: "900" },
  loginModalTitle: {
    color: colors.textPrimary,
    fontSize: 21,
    fontWeight: "800",
    marginTop: 5,
    textAlign: "center",
  },
  loginModalCopy: {
    color: colors.textSubtle,
    fontSize: 12,
    lineHeight: 18,
    marginTop: 6,
    marginBottom: 16,
  },
  loginInputLabel: {
    color: colors.textPrimary,
    fontSize: 11,
    fontWeight: "800",
    marginBottom: 6,
  },
  loginInput: {
    minHeight: 46,
    borderColor: colors.borderMuted,
    borderWidth: 1,
    borderRadius: 8,
    backgroundColor: colors.white,
    color: colors.textSecondary,
    fontSize: 14,
    paddingHorizontal: 11,
  },
  loginChangePhone: { alignSelf: "flex-start", paddingVertical: 8 },
  loginChangePhoneText: { color: colors.accent, fontSize: 11, fontWeight: "800" },
  loginGuestDivider: {
    flexDirection: "row",
    alignItems: "center",
    gap: 10,
    marginTop: 14,
    marginBottom: 10,
  },
  loginDividerLine: { flex: 1, height: StyleSheet.hairlineWidth, backgroundColor: colors.borderStrong },
  loginDividerText: { color: colors.textSubtle, fontSize: 11 },
  guestButton: {
    minHeight: 44,
    alignItems: "center",
    justifyContent: "center",
    borderColor: colors.lineGreen,
    borderWidth: 1,
    borderRadius: 9,
    backgroundColor: colors.surfaceGreen,
  },
  guestButtonText: { color: colors.accent, fontSize: 13, fontWeight: "800" },
  errorText: {
    color: colors.danger,
    fontSize: 13,
    fontWeight: "700",
    lineHeight: 19,
  },
  successText: { color: colors.success, fontSize: 12, lineHeight: 17 },
  loader: { marginVertical: 5 },
  discoverSection: { gap: 9, paddingVertical: 4 },
  discoverTitle: {
    color: colors.textPrimary,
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
    borderColor: colors.borderSoft,
    borderWidth: 1,
    borderRadius: 10,
    backgroundColor: colors.white,
    paddingHorizontal: 10,
    paddingVertical: 9,
  },
  discoverIcon: {
    width: 32,
    height: 32,
    borderRadius: 9,
    overflow: "hidden",
    backgroundColor: colors.surfaceGreenSoft,
    color: colors.accentStrong,
    fontSize: 17,
    lineHeight: 32,
    textAlign: "center",
  },
  discoverCopy: { flex: 1 },
  discoverName: { color: colors.textPrimary, fontSize: 11, fontWeight: "800" },
  comingSoon: {
    maxWidth: 75,
    color: colors.warning,
    fontSize: 7,
    fontWeight: "800",
    textAlign: "right",
  },
  bottomNav: {
    minHeight: 67,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-around",
    borderTopColor: colors.border,
    borderTopWidth: StyleSheet.hairlineWidth,
    backgroundColor: colors.white,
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
  bottomNavIconPillActive: { backgroundColor: colors.surfaceGreenSoft },
  bottomNavIcon: {
    color: colors.navInactive,
    fontSize: 18,
    lineHeight: 22,
    fontWeight: "700",
  },
  bottomNavIconActive: { color: colors.primary },
  bottomNavText: { color: colors.navInactive, fontSize: 9, fontWeight: "700" },
  bottomNavTextActive: { color: colors.primary },
  drawerBackdrop: {
    flex: 1,
    flexDirection: "row",
    backgroundColor: colors.darkScrim,
  },
  drawerScrim: { ...StyleSheet.absoluteFillObject },
  drawerPanel: {
    height: "100%",
    backgroundColor: colors.page,
    paddingHorizontal: 18,
    paddingTop: 24,
    elevation: 18,
    shadowColor: colors.black,
    shadowOpacity: 0.2,
    shadowRadius: 14,
    shadowOffset: { width: 4, height: 0 },
  },
  drawerHeading: {
    minHeight: 54,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    borderBottomColor: colors.borderSoft,
    borderBottomWidth: StyleSheet.hairlineWidth,
    marginBottom: 10,
    paddingBottom: 10,
  },
  drawerItem: {
    minHeight: 52,
    flexDirection: "row",
    alignItems: "center",
    gap: 12,
    borderBottomColor: colors.borderDark,
    borderBottomWidth: StyleSheet.hairlineWidth,
    paddingHorizontal: 4,
  },
  drawerItemActive: {
    borderBottomWidth: 0,
    borderRadius: 10,
    backgroundColor: colors.surfaceGreen,
    paddingHorizontal: 8,
  },
  drawerItemIcon: {
    width: 28,
    color: colors.primary,
    fontSize: 18,
    textAlign: "center",
  },
  drawerItemText: { color: colors.textPrimary, fontSize: 14, fontWeight: "700" },
  drawerItemTextActive: { color: colors.primary },
  swapButton: {
    alignSelf: "center",
    width: 38,
    height: 38,
    alignItems: "center",
    justifyContent: "center",
    marginTop: 7,
    marginBottom: 0,
    borderColor: colors.borderStrong,
    borderWidth: 1,
    borderRadius: 19,
    backgroundColor: colors.white,
  },
  swapButtonText: { color: colors.accent, fontSize: 20, fontWeight: "800" },
  resultsScreen: {
    gap: 12,
    padding: 14,
    borderColor: colors.border,
    borderWidth: 1,
    borderRadius: 14,
    backgroundColor: colors.white,
  },
  resultsHeader: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    gap: 10,
    marginBottom: 2,
  },
  resultsTitle: {
    color: colors.textPrimary,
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
    borderColor: colors.border,
    borderWidth: 1,
    borderRadius: 12,
    backgroundColor: colors.white,
  },
  backButton: {
    minHeight: 42,
    alignItems: "center",
    justifyContent: "center",
    paddingHorizontal: 12,
    borderColor: colors.borderGreen,
    borderWidth: 1,
    borderRadius: 9,
    backgroundColor: colors.white,
  },
  backButtonText: { color: colors.accent, fontSize: 12, fontWeight: "800" },
  resultRouteCard: {
    gap: 8,
    padding: 12,
    borderColor: colors.border,
    borderWidth: 1,
    borderRadius: 11,
    backgroundColor: colors.cardSoft,
  },
  resultRouteHeading: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    gap: 8,
  },
  resultBusCount: {
    color: colors.accent,
    backgroundColor: colors.surfaceGreenSoft,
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
    borderColor: colors.border,
    borderWidth: 1,
    borderRadius: 9,
    backgroundColor: colors.white,
  },
  resultBusAction: { color: colors.accent, fontSize: 10, fontWeight: "800" },
  recentSearchSection: {
    gap: 8,
    padding: 14,
    borderColor: colors.border,
    borderWidth: 1,
    borderRadius: 14,
    backgroundColor: colors.white,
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
    backgroundColor: colors.surfaceGreenSoft,
    color: colors.accent,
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
    borderColor: colors.border,
    borderWidth: 1,
    borderRadius: 9,
    backgroundColor: colors.cardSoft,
    paddingHorizontal: 10,
  },
  recentSearchOpen: { flex: 1, justifyContent: "center", minHeight: 48 },
  recentSearchRoute: { color: colors.textPrimary, fontSize: 12, fontWeight: "800" },
  recentSearchDelete: {
    minHeight: 40,
    justifyContent: "center",
    paddingHorizontal: 8,
  },
  recentSearchDeleteText: { color: colors.dangerMuted, fontSize: 11, fontWeight: "800" },
  bottomTools: { gap: 10, paddingTop: 4 },
  toolGrid: { flexDirection: "row", flexWrap: "wrap", gap: 10 },
  toolCard: {
    flexGrow: 1,
    flexBasis: 145,
    minHeight: 120,
    borderRadius: 13,
    borderColor: colors.border,
    borderWidth: 1,
    backgroundColor: colors.white,
    padding: 13,
  },
  toolIcon: {
    width: 29,
    height: 29,
    overflow: "hidden",
    borderRadius: 9,
    backgroundColor: colors.surfaceGreen,
    color: colors.accentStrong,
    fontSize: 18,
    lineHeight: 29,
    textAlign: "center",
    fontWeight: "800",
  },
  toolTitle: {
    color: colors.textPrimary,
    fontSize: 12,
    fontWeight: "800",
    marginTop: 9,
  },
  toolCopy: { color: colors.textSubtle, fontSize: 12, lineHeight: 18, marginTop: 8 },
  toolModalBackdrop: {
    flex: 1,
    justifyContent: "center",
    backgroundColor: colors.darkOverlay,
    padding: 16,
  },
  toolModalCard: {
    width: "100%",
    maxWidth: 560,
    maxHeight: "90%",
    alignSelf: "center",
    overflow: "hidden",
    borderRadius: 16,
    backgroundColor: colors.white,
    padding: 17,
  },
  phrasebookModalCard: { height: "90%" },
  toolModalHeader: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    gap: 12,
    minHeight: 54,
    marginTop: -17,
    marginHorizontal: -17,
    marginBottom: 14,
    paddingHorizontal: 17,
    backgroundColor: colors.primary,
  },
  toolModalTitle: {
    flex: 1,
    color: colors.white,
    fontSize: 18,
    fontWeight: "800",
  },
  primaryModalClose: { backgroundColor: colors.primaryDark },
  primaryModalCloseText: { color: colors.white },
  settingsOptions: { gap: 9 },
  settingsRow: {
    minHeight: 54,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    gap: 8,
    borderColor: colors.border,
    borderWidth: 1,
    borderRadius: 10,
    backgroundColor: colors.cardSoft,
    paddingHorizontal: 12,
  },
  settingsRowText: { color: colors.textPrimary, fontSize: 13, fontWeight: "700" },
  feedbackInput: {
    minHeight: 120,
    textAlignVertical: "top",
    borderColor: colors.border,
    borderWidth: 1,
    borderRadius: 10,
    color: colors.textPrimary,
    padding: 12,
    marginTop: 12,
  },
  disabledButton: { opacity: 0.5 },
  memberSignInButton: {
    minHeight: 44,
    alignItems: "center",
    justifyContent: "center",
    borderRadius: 9,
    backgroundColor: colors.accentStrong,
    paddingHorizontal: 14,
  },
  memberSignInButtonText: { color: colors.white, fontSize: 13, fontWeight: "800" },
  crowdPill: {
    alignSelf: "flex-start",
    borderRadius: 20,
    backgroundColor: colors.surfaceGreenTintAlt,
    marginTop: 8,
    paddingHorizontal: 10,
    paddingVertical: 4,
  },
  crowdPillYellow: { backgroundColor: colors.warningYellow },
  crowdPillOrange: { backgroundColor: colors.warningBackground },
  crowdPillRed: { backgroundColor: colors.dangerBackground },
  crowdPillText: { color: colors.crowdGreen, fontSize: 10, fontWeight: "800" },
  crowdPillTextYellow: { color: colors.crowdYellow },
  crowdPillTextOrange: { color: colors.warningStrong },
  crowdPillTextRed: { color: colors.crowdRed },
});

const styles = baseStyles;
