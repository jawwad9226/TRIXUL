import { useContext, useMemo, useState } from "react";
import {
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from "react-native";
import everydayPhrases from "../data/everydayPhrases";
import { LanguageContext, translateText } from "../localization";
import { colors } from "../theme/colors";

const languages = ["English", "Hindi", "Marathi"];
const translationKeys = {
  English: "english",
  Hindi: "hindi",
  Marathi: "marathi",
};

export default function EverydayPhrasebook({ language = "Hindi" }) {
  const appLanguage = useContext(LanguageContext);
  const [targetLanguage, setTargetLanguage] = useState(
    language === "English" ? "Hindi" : language,
  );
  const t = (text) => translateText(text, appLanguage);
  const [query, setQuery] = useState("");
  const filteredPhrases = useMemo(() => {
    const normalizedQuery = query.trim().toLocaleLowerCase();
    if (!normalizedQuery) return everydayPhrases;
    return everydayPhrases.filter((phrase) =>
      [phrase.english, phrase.hindi, phrase.marathi, phrase.context]
        .join(" ")
        .toLocaleLowerCase()
        .includes(normalizedQuery),
    );
  }, [query]);

  return (
    <View style={styles.container}>
      <View accessibilityRole="tablist" style={styles.languageRow}>
        {languages.map((option) => (
          <Pressable
            accessibilityRole="tab"
            accessibilityState={{ selected: targetLanguage === option }}
            key={option}
            onPress={() => setTargetLanguage(option)}
            style={[
              styles.languageChip,
              targetLanguage === option && styles.languageChipSelected,
            ]}
          >
            <Text
              style={[
                styles.languageText,
                targetLanguage === option && styles.languageTextSelected,
              ]}
            >
              {option}
            </Text>
          </Pressable>
        ))}
      </View>
      <TextInput
        accessibilityLabel={t("Search a phrase or situation")}
        onChangeText={setQuery}
        placeholder={`⌕ ${t("Search a phrase or situation")}`}
        placeholderTextColor={colors.placeholder}
        style={styles.search}
        value={query}
      />
      <ScrollView
        contentContainerStyle={styles.phraseList}
        keyboardShouldPersistTaps="handled"
        style={styles.scroll}
      >
        {filteredPhrases.map((phrase) => (
          <View key={phrase.id} style={styles.phraseCard}>
            <Text style={styles.english}>{phrase.english}</Text>
            <Text style={styles.translation}>
              {phrase[translationKeys[targetLanguage]]}
            </Text>
            <Text style={styles.context}>{t(phrase.context)}</Text>
          </View>
        ))}
        {filteredPhrases.length === 0 ? (
          <Text style={styles.empty}>
            {t("No phrases found.")}
          </Text>
        ) : null}
      </ScrollView>
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, gap: 10 },
  languageRow: {
    flexDirection: "row",
    borderBottomColor: colors.border,
    borderBottomWidth: StyleSheet.hairlineWidth,
  },
  languageChip: {
    flex: 1,
    alignItems: "center",
    borderBottomColor: colors.transparent,
    borderBottomWidth: 2,
    paddingHorizontal: 8,
    paddingVertical: 10,
  },
  languageChipSelected: { borderBottomColor: colors.primary },
  languageText: { color: colors.textMuted, fontSize: 12, fontWeight: "700" },
  languageTextSelected: { color: colors.accent },
  search: {
    minHeight: 42,
    borderColor: colors.border,
    borderWidth: 1,
    borderRadius: 9,
    backgroundColor: colors.guidePage,
    color: colors.textPrimary,
    paddingHorizontal: 11,
  },
  scroll: { flex: 1, minHeight: 180 },
  phraseList: { gap: 8, paddingBottom: 8 },
  phraseCard: {
    borderColor: colors.border,
    borderWidth: 1,
    borderRadius: 10,
    backgroundColor: colors.cardSoft,
    padding: 11,
    gap: 4,
  },
  translation: { color: colors.textMuted, fontSize: 12, fontWeight: "700" },
  english: { color: colors.textPrimary, fontSize: 14, fontWeight: "800" },
  context: { color: colors.textSubtle, fontSize: 11, lineHeight: 16 },
  empty: { color: colors.textSubtle, paddingVertical: 16, textAlign: "center" },
});
