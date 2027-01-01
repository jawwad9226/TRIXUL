const test = require("node:test");
const assert = require("node:assert/strict");
const { getRecentStops, getStopSuggestions } = require("../utils/stopSearch");

const stops = [
  { stop_id: "1", stop_name: "Pune Station" },
  { stop_id: "2", stop_name: "Market Road" },
  { stop_id: "3", stop_name: "Central Square" },
  { stop_id: "4", stop_name: "Lake View" },
  { stop_id: "5", stop_name: "Garden Street" },
];

test("suggests the intended stop for a phonetic spelling", () => {
  assert.equal(getStopSuggestions(stops, "Poonay Stasion")[0].stop_id, "1");
});

test("prioritizes direct name matches over fuzzy matches", () => {
  const matches = getStopSuggestions(stops, "Market");
  assert.equal(matches[0].stop_id, "2");
});

test("returns no unfiltered list for an empty query", () => {
  assert.deepEqual(getStopSuggestions(stops, ""), []);
});

test("never returns more than four suggestions", () => {
  assert.equal(getStopSuggestions(stops, "a", 20).length, 4);
});

test("ignores missing and duplicate recent stops when nothing is selected", () => {
  assert.deepEqual(getRecentStops(stops, "", ["missing", "2", "2", "1"]), [
    stops[1],
    stops[0],
  ]);
});

test("puts the selected stop first and caps recent stops at four", () => {
  assert.deepEqual(getRecentStops(stops, "3", ["4", "5", "2", "1"]), [
    stops[2],
    stops[3],
    stops[4],
    stops[1],
  ]);
});
