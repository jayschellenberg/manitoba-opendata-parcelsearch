// linc.js — the LINC parcel key: "<3-digit municipality number>R<roll, 9 digits>".
//
// A roll number repeats across municipalities (roll 707400 exists in more than
// one), so the offline pipelines key every parcel on a LINC instead: the MAO
// municipality number, the letter R, then the roll with its dot removed and
// left-padded to nine digits — six for the roll, three for the sub-roll.
// Built by mao-assembly/scripts/1CombineMBFiles.R and r/parcel_history_lib.R
// (make_linc). Examples:
//
//   "168R707400000"  → municipality 168, roll 707400.000
//   "101R000100000"  → municipality 101, roll 100.000
//   "135R012345010"  → municipality 135, roll 12345.010
//
// Typed into a Roll # box it names one parcel province-wide, so no
// municipality has to be picked first.
//
// Pure and import-free so it unit-tests without the browser.

// Every Manitoba municipality number is three digits (101-792) and no roll
// has more than six whole digits, so a LINC is 3 + R + 9. A longer roll part
// is accepted (the builders pad but never truncate), a shorter one is not:
// "168R7074" could mean roll 7074 or roll 7.074, and guessing would return
// the wrong parcel with no sign anything was guessed.
const LINC_RE = /^(\d{3})R(\d{9,})$/i;

/**
 * Parse one token as a LINC.
 *
 * @returns {{linc: string, muniNo: number, roll: string} | null}
 *   `roll` in ROLL_ENTRY's stored form ("707400.000"); null when the token
 *   is not a LINC (a plain roll number, or anything else).
 */
export function parseLinc(input) {
  const m = LINC_RE.exec(String(input ?? '').trim());
  if (!m) return null;
  const digits = m[2];
  const whole = digits.slice(0, -3).replace(/^0+(?=\d)/, '');
  return {
    linc: `${m[1]}R${digits}`,
    muniNo: Number(m[1]),
    roll: `${whole}.${digits.slice(-3)}`,
  };
}

/** True when any of the tokens is a LINC. */
export function hasLinc(tokens) {
  return (tokens || []).some((t) => parseLinc(t) !== null);
}
