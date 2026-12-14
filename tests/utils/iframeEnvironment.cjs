const { TestEnvironment } = require('jest-environment-jsdom');

// window.top is unforgeable. Use jsdom's public API to model the embedding window.
module.exports = class IframeEnvironment extends TestEnvironment {
  constructor(...args) {
    super(...args);
    this.global.setWindowTop = top => this.dom.reconfigure({ windowTop: top });
  }
};
