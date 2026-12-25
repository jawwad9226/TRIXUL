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
      <Text style={styles.intro}>
        {t(
          "Handy, conversational phrases for everyday bus trips. These are curated phrases, not live machine translations.",
        )}
      </Text>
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
        placeholder={t("Search a phrase or situation")}
        placeholderTextColor="#7b8c91"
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
            <Text style={styles.translation}>
              {phrase[translationKeys[targetLanguage]]}
            </Text>
            <Text style={styles.english}>{phrase.english}</Text>
            <Text style={styles.context}>{t(phrase.context)}</Text>
          </View>
        ))}
        {filteredPhrases.length === 0 ? (
          <Text style={styles.empty}>
            {t("No phrases found. Try another word.")}
          </Text>
        ) : null}
      </ScrollView>
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, gap: 10 },
  intro: { color: "#65766c", fontSize: 13, lineHeight: 19 },
  languageRow: { flexDirection: "row", gap: 8 },
  languageChip: {
    borderColor: "#dce6e2",
    borderWidth: 1,
    borderRadius: 18,
    paddingHorizontal: 12,
    paddingVertical: 7,
  },
  languageChipSelected: { backgroundColor: "#eaf3ed", borderColor: "#83a995" },
  languageText: { color: "#52645a", fontSize: 12, fontWeight: "700" },
  languageTextSelected: { color: "#285d4f" },
  search: {
    minHeight: 42,
    borderColor: "#e6ece7",
    borderWidth: 1,
    borderRadius: 9,
    color: "#20342f",
    paddingHorizontal: 11,
  },
  scroll: { flex: 1, minHeight: 180 },
  phraseList: { gap: 8, paddingBottom: 8 },
  phraseCard: {
    borderColor: "#e6ece7",
    borderWidth: 1,
    borderRadius: 10,
    backgroundColor: "#fbfdfb",
    padding: 11,
    gap: 4,
  },
  translation: { color: "#20342f", fontSize: 17, fontWeight: "800" },
  english: { color: "#52645a", fontSize: 12, fontWeight: "700" },
  context: { color: "#788780", fontSize: 11, lineHeight: 16 },
  empty: { color: "#788780", paddingVertical: 16, textAlign: "center" },
});
