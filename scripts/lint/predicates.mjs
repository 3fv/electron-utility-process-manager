/**
 * The null guards the lint rules use. The rules cannot import `@3fv/guard`:
 * that library is itself linted with these rules, so they depend on no
 * library they check.
 */

/**
 * True when `value` is neither `null` nor `undefined`.
 *
 * @param {unknown} value the value to test
 * @returns {boolean} whether `value` holds a value
 */
export function isDefined(value) {
  // raw-null-guard: this is the null guard itself; the rules may not import @3fv/guard
  return value !== null && value !== undefined
}

/**
 * True when `value` is `null` or `undefined`.
 *
 * @param {unknown} value the value to test
 * @returns {boolean} whether `value` holds no value
 */
export function isNil(value) {
  return !isDefined(value)
}
