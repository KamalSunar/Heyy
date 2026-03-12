"use strict";

function createRoundRobinStore() {
  const positions = new Map();

  return {
    next(ruleId, optionsCount) {
      if (!ruleId || optionsCount <= 0) {
        return 0;
      }

      const current = positions.get(ruleId) || 0;
      const index = current % optionsCount;
      positions.set(ruleId, current + 1);
      return index;
    },
    clear() {
      positions.clear();
    },
  };
}

module.exports = {
  createRoundRobinStore,
};
