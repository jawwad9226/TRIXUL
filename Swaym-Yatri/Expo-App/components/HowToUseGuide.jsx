import {
  useCallback,
  useContext,
  useEffect,
  useRef,
  useState,
} from "react";
import {
  Animated,
  Pressable,
  Platform,
  StyleSheet,
  Text,
  View,
  useWindowDimensions,
} from "react-native";
import { LanguageContext, translateText } from "../localization";

const guideSteps = [
  { title: "Choose your stops" },
  { title: "Choose your destination" },
  { title: "Find the right bus" },
  { title: "Follow your trip" },
];

export default function HowToUseGuide({
  step,
  title,
  description,
  targetKey,
  targetRef,
  rootRef,
  onChangeStep,
  onClose,
  onComplete,
  onTargetReady,
  isNavigating,
  totalSteps: totalStepCount = guideSteps.length,
  canAdvance = true,
}) {
  const language = useContext(LanguageContext);
  const { width, height } = useWindowDimensions();
  const [targetMeasurement, setTargetMeasurement] = useState(null);
  const targetRect =
    targetMeasurement?.key === targetKey ? targetMeasurement.rect : null;
  const [overlaySize, setOverlaySize] = useState({ width, height });
  const measurementGeneration = useRef(0);
  const [transition] = useState(() => new Animated.Value(0));
  const [pulse] = useState(() => new Animated.Value(0));
  const currentStep = guideSteps[step] || guideSteps[0];
  const t = (text) => translateText(text, language);

  const measureTarget = useCallback((
    onMeasured = () => {},
    generation = measurementGeneration.current,
  ) => {
    const root = rootRef?.current;
    const target = targetRef?.current;
    if (!root?.measureInWindow || !target?.measureInWindow) {
      if (generation !== measurementGeneration.current) return;
      onMeasured(false);
      return;
    }

    root.measureInWindow((rootX, rootY) => {
      target.measureInWindow((x, y, targetWidth, targetHeight) => {
        if (generation !== measurementGeneration.current) return;
        if (!targetWidth || !targetHeight) {
          onMeasured(false);
          return;
        }
        setTargetMeasurement({
          key: targetKey,
          rect: {
            x: Math.max(0, x - rootX - 5),
            y: Math.max(0, y - rootY - 5),
            width: targetWidth + 10,
            height: targetHeight + 10,
          },
        });
        onMeasured(true);
        onTargetReady?.();
      });
    });
  }, [onTargetReady, rootRef, targetRef, targetKey]);

  useEffect(() => {
    let stopped = false;
    let timer;
    const generation = ++measurementGeneration.current;

    const waitForTarget = () => {
      measureTarget((found) => {
        if (stopped || found) return;
        timer = setTimeout(waitForTarget, 150);
      }, generation);
    };

    timer = setTimeout(waitForTarget, 180);
    return () => {
      stopped = true;
      clearTimeout(timer);
      measurementGeneration.current += 1;
    };
  }, [step, targetKey, width, height, measureTarget]);

  useEffect(() => {
    transition.setValue(0);
    Animated.timing(transition, {
      toValue: 1,
      duration: 200,
      useNativeDriver: Platform.OS !== "web",
    }).start();
  }, [step, transition]);

  useEffect(() => {
    const animation = Animated.loop(
      Animated.sequence([
        Animated.timing(pulse, {
          toValue: 1,
          duration: 700,
          useNativeDriver: Platform.OS !== "web",
        }),
        Animated.timing(pulse, {
          toValue: 0,
          duration: 700,
          useNativeDriver: Platform.OS !== "web",
        }),
      ]),
    );
    animation.start();
    return () => animation.stop();
  }, [pulse]);

  const size = overlaySize;
  const cardHeight = Math.min(250, size.height * 0.46);
  const cardTop = targetRect
    ? targetRect.y + targetRect.height + cardHeight + 20 < size.height
      ? targetRect.y + targetRect.height + 12
      : targetRect.y > cardHeight + 24
        ? targetRect.y - cardHeight - 12
        : Math.max(12, size.height - cardHeight - 12)
    : 20;
  const pulseScale = pulse.interpolate({
    inputRange: [0, 1],
    outputRange: [1, 1.035],
  });

  return (
    <View
      onLayout={(event) => {
        const { width: layoutWidth, height: layoutHeight } =
          event.nativeEvent.layout;
        setOverlaySize({ width: layoutWidth, height: layoutHeight });
        measureTarget();
      }}
      pointerEvents="box-none"
      style={StyleSheet.absoluteFill}
    >
      {targetRect ? (
        <>
          <View
            pointerEvents="auto"
            style={[
              styles.scrim,
              { left: 0, top: 0, width: size.width, height: targetRect.y },
            ]}
          />
          <View
            pointerEvents="auto"
            style={[
              styles.scrim,
              {
                left: 0,
                top: targetRect.y,
                width: targetRect.x,
                height: targetRect.height,
              },
            ]}
          />
          <View
            pointerEvents="auto"
            style={[
              styles.scrim,
              {
                left: targetRect.x + targetRect.width,
                top: targetRect.y,
                width: Math.max(
                  0,
                  size.width - targetRect.x - targetRect.width,
                ),
                height: targetRect.height,
              },
            ]}
          />
          <View
            pointerEvents="auto"
            style={[
              styles.scrim,
              {
                left: 0,
                top: targetRect.y + targetRect.height,
                width: size.width,
                height: Math.max(
                  0,
                  size.height - targetRect.y - targetRect.height,
                ),
              },
            ]}
          />
          <Animated.View
            pointerEvents="none"
            style={[
              styles.targetOutline,
              {
                left: targetRect.x,
                top: targetRect.y,
                width: targetRect.width,
                height: targetRect.height,
                opacity: transition,
                transform: [{ scale: pulseScale }],
              },
            ]}
          />
        </>
      ) : null}
      <Animated.View
        accessibilityRole="summary"
        onLayout={() => measureTarget()}
        style={[
          styles.card,
          {
            left: 16,
            right: 16,
            top: cardTop,
            maxHeight: cardHeight,
            opacity: transition,
            transform: [
              {
                translateY: transition.interpolate({
                  inputRange: [0, 1],
                  outputRange: [12, 0],
                }),
              },
            ],
          },
        ]}
      >
        <View style={styles.header}>
          <Text style={styles.stepCount}>
            {t(`STEP ${step + 1} OF ${totalStepCount}`)}
          </Text>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={t("Close guide")}
            hitSlop={8}
            onPress={onClose}
            style={styles.closeButton}
          >
            <Text style={styles.closeText}>×</Text>
          </Pressable>
        </View>
        {isNavigating || !targetRect ? (
          <Text accessibilityRole="text" style={styles.hint}>
            {t("Locating this feature…")}
          </Text>
        ) : (
          <>
            <Text style={styles.title}>{t(title || currentStep.title)}</Text>
            <Text style={styles.description}>{t(description)}</Text>
            <Text style={styles.hint}>
              {t("Try the highlighted control, or use Next to continue.")}
            </Text>
          </>
        )}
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
                disabled={isNavigating || !targetRect}
                onPress={() => onChangeStep(step - 1)}
                style={[
                  styles.back,
                  (isNavigating || !targetRect) && styles.actionDisabled,
                ]}
              >
                <Text style={styles.backText}>{t("Back")}</Text>
              </Pressable>
            ) : null}
            <Pressable
              accessibilityRole="button"
              disabled={!canAdvance || isNavigating || !targetRect}
              onPress={() =>
                step === totalStepCount - 1
                  ? onComplete()
                  : onChangeStep(step + 1)
              }
              style={[
                styles.next,
                (!canAdvance || isNavigating || !targetRect) &&
                  styles.nextDisabled,
              ]}
            >
              <Text style={styles.nextText}>
                {t(step === totalStepCount - 1 ? "Finish" : "Next")}
              </Text>
            </Pressable>
          </View>
        </View>
      </Animated.View>
    </View>
  );
}

const styles = StyleSheet.create({
  scrim: {
    position: "absolute",
    backgroundColor: "rgba(12, 22, 16, 0.7)",
  },
  targetOutline: {
    position: "absolute",
    borderWidth: 3,
    borderColor: "#69d59c",
    borderRadius: 13,
    shadowColor: "#69d59c",
    shadowOpacity: 0.9,
    shadowRadius: 10,
    elevation: 8,
  },
  card: {
    position: "absolute",
    gap: 8,
    borderRadius: 16,
    borderWidth: 1,
    borderColor: "#dce9df",
    backgroundColor: "#fff",
    padding: 16,
    shadowColor: "#000",
    shadowOpacity: 0.2,
    shadowRadius: 16,
    shadowOffset: { width: 0, height: 8 },
    elevation: 12,
  },
  header: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
  },
  stepCount: {
    color: "#357764",
    fontSize: 10,
    fontWeight: "900",
    letterSpacing: 1,
  },
  closeButton: { width: 30, height: 30, alignItems: "center", justifyContent: "center" },
  closeText: { color: "#52645a", fontSize: 24, lineHeight: 27 },
  title: { color: "#20342f", fontSize: 18, fontWeight: "800" },
  description: { color: "#52645a", fontSize: 13, lineHeight: 19 },
  hint: { color: "#357764", fontSize: 11, fontWeight: "700" },
  footer: { gap: 12, marginTop: 2 },
  dots: { flexDirection: "row", justifyContent: "center", gap: 6 },
  dot: { width: 7, height: 7, borderRadius: 4, backgroundColor: "#dce6e2" },
  dotActive: { width: 18, backgroundColor: "#357764" },
  actions: { flexDirection: "row", justifyContent: "flex-end", gap: 8 },
  back: { minHeight: 42, justifyContent: "center", paddingHorizontal: 15 },
  backText: { color: "#52645a", fontSize: 13, fontWeight: "700" },
  next: {
    minHeight: 42,
    justifyContent: "center",
    borderRadius: 9,
    backgroundColor: "#357764",
    paddingHorizontal: 17,
  },
  nextDisabled: { opacity: 0.5 },
  actionDisabled: { opacity: 0.5 },
  nextText: { color: "#fff", fontSize: 13, fontWeight: "800" },
});
