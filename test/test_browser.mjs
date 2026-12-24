import {POLL_INTERVAL, context as testContext} from "./browser-runner.js";

if (!testContext) {
  throw new Error("test context not initialized");
}

await buildAndRunTests(testContext);

async function buildAndRunTests({driver, extensionUrl, grep, browserHeadless, reporter}) {
  const testPromises = new Map();

  const testPath = `test/test.html?grep=${encodeURIComponent(grep)}${browserHeadless ? '&browserHeadless=1' : ''}`;
  await driver.get(`${extensionUrl}${testPath}`);
  await driver.wait(async () => {
    return await driver.executeScript(() => {
      return !!globalThis.__TEST_SUITE__;
    });
  }, 10000);
  const suite = await driver.executeScript(() => {
    return globalThis.__TEST_SUITE__;
  });

  function renderSuiteTree(suiteNode) {
    suiteNode.hooks.forEach((hookNode) => {
      const {id, type, title, timeout, slow} = hookNode;
      const {promise, resolve, reject} = Promise.withResolvers();
      testPromises.set(id, {promise, resolve, reject});
      globalThis[type](title, async function () {
        this.timeout(timeout !== 0 ? timeout + 5000 : timeout);
        this.slow(slow !== 0 ? slow + 2500 : slow);
        const result = await promise;
        switch (result.state) {
          case "pending": {
            this.skip();
            break;
          }
          case "failed": {
            const err = new Error(result.error.message || 'unexpected hook failure');
            err.stack = result.error.stack;
            throw err;
          }
        }
      });
    });

    suiteNode.tests.forEach((test) => {
      const {id, title, timeout, slow} = test;
      const {promise, resolve, reject} = Promise.withResolvers();
      testPromises.set(id, {promise, resolve, reject});
      it(title, async function () {
        this.timeout(timeout !== 0 ? timeout + 5000 : timeout);
        this.slow(slow !== 0 ? slow + 2500 : slow);
        const result = await promise;
        switch (result.state) {
          case "pending": {
            this.skip();
            break;
          }
          case "failed": {
            const err = new Error(result.error.message || 'unexpected test failure');
            err.stack = result.error.stack;
            throw err;
          }
        }
      });
    });

    suiteNode.suites.forEach((childSuite) => {
      describe(childSuite.title, function () {
        renderSuiteTree(childSuite);
      });
    });
  }

  before(async function () {
    this.timeout(0);
    (async () => {
      try {
        while (true) {
          const newResults = await driver.executeScript(() => {
            return globalThis.__TEST_QUEUE__.splice(0, globalThis.__TEST_QUEUE__.length);
          });

          let done = false;
          for (const result of newResults) {
            if (result.done) { done = true; break; }
            // An unexpected id (e.g. a stray or unknown runnable) must not
            // abort the loop, which would flush every later result as pending.
            testPromises.get(result.id)?.resolve(result);
          }
          if (done) { break; }

          await new Promise(resolve => setTimeout(resolve, POLL_INTERVAL));
        }
      } finally {
        for (const [id, {resolve}] of testPromises) {
          resolve({id, state: "pending"});
        }
      }
    })();
  });

  renderSuiteTree(suite);
}
