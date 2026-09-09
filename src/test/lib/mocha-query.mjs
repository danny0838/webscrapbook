/**
 * A jQuery-style extension of `describe`/`context`/`it` for chainable and
 * conditional skip or xfail.
 *
 * Can generally be imported/aliased as:
 *   - $it = $(it) = MochaQuery(it)
 *   - $context = $(context) = MochaQuery(context)
 *   - $describe = $(describe) = MochaQuery(describe)
 *
 * Usage:
 *   .skip([reason])           // skip (if not yet skipped)
 *   .skipIf(cond [, reason])  // skip if cond (and not yet skipped)
 *   .xfail([reason])          // expect fail (if not yet skipped/xfailed)
 *   .xfailIf(cond [, reason]) // expect fail if cond (and not yet skipped/xfailed)
 *
 *   MochaQuery(it)
 *     .skipIf(cond1, skipReason1)
 *     .skipIf(cond2, skipReason2)
 *     .xfail(xfailReason)
 *     (title, callback)
 *
 *   MochaQuery(describe)
 *     .skipIf(cond1, skipReason1)
 *     .skipIf(cond2, skipReason2)
 *     (title, callback)
 *
 * Copyright Danny Lin 2024
 * Distributed under the MIT License
 * https://opensource.org/licenses/MIT
 */
function MochaQuery(func, state = {}) {
  return new Proxy(func, new MochaQuery.Handler(state));
}

MochaQuery.Handler = class Handler {
  constructor(state) {
    this.state = state;
  }

  get(target, prop, receiver) {
    if (Object.hasOwn(MochaQuery.methods, prop)) {
      return MochaQuery(target, {...this.state, method: prop});
    }
    return Reflect.get(target, prop, receiver);
  }

  apply(target, thisArg, args) {
    const methods = MochaQuery.methods, method = methods[this.state.method];
    if (method) {
      const next = {...this.state, method: null};
      method.call(methods, next, ...args);
      return MochaQuery(target, next);
    }

    const [title, callback, ...rest] = args;
    switch (this.state.mode) {
      case 'skip': {
        const reason = this.state.reason ? ` (${this.state.reason})` : '';
        const titleNew = `${title} - skipped${reason}`;
        return target.skip.call(thisArg, titleNew, callback, ...rest);
      }
      case 'xfail': {
        const reason = this.state.reason ? ` (${this.state.reason})` : '';
        const titleNew = `${title} - expected failure${reason}`;
        const callbackNew = async function (...args) {
          try {
            await callback.apply(this, args);
          } catch {
            return;
          }
          throw new Error('unexpected success');
        };
        callbackNew.toString = () => callback.toString();
        return target.call(thisArg, titleNew, callbackNew, ...rest);
      }
    }

    return Reflect.apply(target, thisArg, args);
  }
};

MochaQuery.methods = {
  skip(state, reason) {
    if (state.mode === 'skip') { return; }
    state.mode = 'skip';
    state.reason = reason;
  },
  skipIf(state, condition, reason) {
    if (state.mode === 'skip') { return; }
    if (condition instanceof MochaQuery.Query) {
      [condition, reason] = [condition.condition, reason || condition.reason];
    }
    if (!condition) { return; }
    state.mode = 'skip';
    state.reason = reason;
  },
  xfail(state, reason) {
    if (state.mode) { return; }
    state.mode = 'xfail';
    state.reason = reason;
  },
  xfailIf(state, condition, reason) {
    if (state.mode) { return; }
    if (condition instanceof MochaQuery.Query) {
      [condition, reason] = [condition.condition, reason || condition.reason];
    }
    if (!condition) { return; }
    state.mode = 'xfail';
    state.reason = reason;
  },
};

MochaQuery.Query = class Query {
  constructor(condition, reason) {
    this.condition = condition;
    this.reason = reason;
  }
};

export {MochaQuery};
