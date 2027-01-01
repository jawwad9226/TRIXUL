function normalize(value) {
  return String(value || "")
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLocaleLowerCase()
    .replace(/[^\w\u0080-\uFFFF]+/g, " ")
    .trim()
    .replace(/\s+/g, " ");
}

function compact(value) {
  return normalize(value).replace(/\s/g, "");
}

function soundCode(value) {
  const letters = compact(value).replace(/[^a-z]/g, "");
  if (!letters) return "";
  const groups = {
    b: "1", f: "1", p: "1", v: "1",
    c: "2", g: "2", j: "2", k: "2", q: "2", s: "2", x: "2", z: "2",
    d: "3", t: "3",
    l: "4",
    m: "5", n: "5",
    r: "6",
  };
  let code = letters[0].toUpperCase();
  let previous = groups[letters[0]] || "";
  for (const letter of letters.slice(1)) {
    const group = groups[letter] || "";
    if (group && group !== previous) code += group;
    previous = group;
  }
  return (code + "000").slice(0, 4);
}

function editDistance(left, right) {
  const leftChars = Array.from(left);
  const rightChars = Array.from(right);
  let previous = Array.from({ length: rightChars.length + 1 }, (_, i) => i);

  for (let row = 1; row <= leftChars.length; row += 1) {
    const current = [row];
    for (let column = 1; column <= rightChars.length; column += 1) {
      current[column] = Math.min(
        current[column - 1] + 1,
        previous[column] + 1,
        previous[column - 1] +
          (leftChars[row - 1] === rightChars[column - 1] ? 0 : 1),
      );
    }
    previous = current;
  }
  return previous[rightChars.length];
}

function scoreName(query, name) {
  const normalizedQuery = normalize(query);
  const normalizedName = normalize(name);
  const queryText = compact(normalizedQuery);
  const nameText = compact(normalizedName);
  if (!queryText || !nameText) return Number.POSITIVE_INFINITY;
  if (normalizedName.includes(normalizedQuery)) return 0;
  if (soundCode(queryText) && soundCode(queryText) === soundCode(nameText))
    return 0.1;

  const distance = editDistance(queryText, nameText);
  const allowedDistance = Math.max(1, Math.floor(queryText.length * 0.3));
  if (distance <= allowedDistance)
    return 0.2 + distance / Math.max(queryText.length, nameText.length);

  const queryCode = soundCode(queryText);
  const nameCode = soundCode(nameText);
  if (queryCode && nameCode) {
    const codeDistance = editDistance(queryCode, nameCode);
    if (codeDistance <= 1)
      return 0.5 + codeDistance / queryCode.length;
  }
  return Number.POSITIVE_INFINITY;
}

function getStopSuggestions(stops, query, limit = 4) {
  const normalizedQuery = normalize(query);
  if (!normalizedQuery || !Array.isArray(stops)) return [];

  return stops
    .map((stop, index) => ({
      stop,
      index,
      score: scoreName(normalizedQuery, stop?.stop_name),
    }))
    .filter((entry) => Number.isFinite(entry.score))
    .sort((left, right) => left.score - right.score || left.index - right.index)
    .slice(0, Math.min(4, Math.max(0, limit)))
    .map(({ stop }) => stop);
}

function getRecentStops(stops, selectedStopId, recentStopIds = []) {
  if (!Array.isArray(stops)) return [];
  const recentIds = Array.isArray(recentStopIds) ? recentStopIds : [];
  const candidateIds = [selectedStopId, ...recentIds].filter(Boolean);
  const recentStops = [];

  for (const stopId of candidateIds) {
    const stop = stops.find((candidate) => candidate?.stop_id === stopId);
    if (stop && !recentStops.some((recentStop) => recentStop.stop_id === stopId)) {
      recentStops.push(stop);
    }
    if (recentStops.length === 4) break;
  }

  return recentStops;
}

module.exports = { getRecentStops, getStopSuggestions, normalize };
