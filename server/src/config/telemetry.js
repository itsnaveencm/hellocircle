/**
 * Minimal ephemeral RAM runtime helper.
 * Zero message logs, zero event histories, zero persistent records.
 */
function clearStateOnExit() {
  // No-op: all state lives in matchmakingState Maps/Arrays and is purged on disconnect.
}

module.exports = {
  clearStateOnExit,
};
