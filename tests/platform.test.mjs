import test from 'node:test';
import assert from 'node:assert/strict';

import {
  isIOSDevice,
  isOtherIOSBrowser,
  isIOSSafari,
  isStandalone,
  shouldAutoShowInstallGuide,
} from '../js/platform.js';

const IPHONE_SAFARI = 'Mozilla/5.0 (iPhone; CPU iPhone OS 17_5 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.5 Mobile/15E148 Safari/604.1';
const IPHONE_CHROME = 'Mozilla/5.0 (iPhone; CPU iPhone OS 17_5 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) CriOS/126.0.6478.54 Mobile/15E148 Safari/604.1';
const IPHONE_FIREFOX = 'Mozilla/5.0 (iPhone; CPU iPhone OS 17_5 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) FxiOS/127.0 Mobile/15E148 Safari/605.1.15';
const IPAD_SAFARI = 'Mozilla/5.0 (iPad; CPU OS 16_6 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/16.6 Mobile/15E148 Safari/604.1';
const MAC_SAFARI = 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.5 Safari/605.1.15';
const ANDROID_CHROME = 'Mozilla/5.0 (Linux; Android 14; Pixel 8) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.0.0 Mobile Safari/537.36';
const WINDOWS_EDGE = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.0.0 Safari/537.36 Edg/126.0.0.0';
const IPHONE_EDGE = 'Mozilla/5.0 (iPhone; CPU iPhone OS 17_5 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.0 EdgiOS/126.0.2592.56 Mobile/15E148 Safari/605.1.15';
const IPHONE_OPERA = 'Mozilla/5.0 (iPhone; CPU iPhone OS 17_5 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) OPiOS/16.0.14.122704 Mobile/15E148 Safari/9537.53';

test('isIOSDevice reconhece iPhone, iPad, iPod e iPadOS em modo desktop', () => {
  assert.equal(isIOSDevice({ userAgent: IPHONE_SAFARI, platform: 'iPhone', maxTouchPoints: 5 }), true);
  assert.equal(isIOSDevice({ userAgent: IPAD_SAFARI, platform: 'iPad', maxTouchPoints: 5 }), true);
  assert.equal(isIOSDevice({ userAgent: 'Mozilla/5.0 (iPod touch; CPU iPhone OS 15_0 like Mac OS X)' }), true);
  // iPadOS 13+ pode se apresentar como Mac com toque.
  assert.equal(isIOSDevice({ userAgent: MAC_SAFARI, platform: 'MacIntel', maxTouchPoints: 5 }), true);
  assert.equal(isIOSDevice({ userAgent: MAC_SAFARI, platform: 'MacIntel', maxTouchPoints: 0 }), false);
  assert.equal(isIOSDevice({ userAgent: ANDROID_CHROME, platform: 'Linux armv8l', maxTouchPoints: 5 }), false);
  assert.equal(isIOSDevice({ userAgent: WINDOWS_EDGE, platform: 'Win32', maxTouchPoints: 0 }), false);
  assert.equal(isIOSDevice(), false);
});

test('isOtherIOSBrowser identifica navegadores que usam WebKit sem a interface do Safari', () => {
  assert.equal(isOtherIOSBrowser(IPHONE_CHROME), true);
  assert.equal(isOtherIOSBrowser(IPHONE_FIREFOX), true);
  assert.equal(isOtherIOSBrowser(IPHONE_EDGE), true);
  assert.equal(isOtherIOSBrowser(IPHONE_OPERA), true);
  assert.equal(isOtherIOSBrowser('Mozilla/5.0 (iPhone) DuckDuckGo/7 Mobile/15E148'), true);
  assert.equal(isOtherIOSBrowser(IPHONE_SAFARI), false);
  assert.equal(isOtherIOSBrowser(ANDROID_CHROME), false);
  assert.equal(isOtherIOSBrowser(''), false);
});

test('isIOSSafari só aceita o Safari de iPhone/iPad', () => {
  assert.equal(isIOSSafari({ userAgent: IPHONE_SAFARI, platform: 'iPhone', maxTouchPoints: 5 }), true);
  assert.equal(isIOSSafari({ userAgent: IPAD_SAFARI, platform: 'iPad', maxTouchPoints: 5 }), true);
  assert.equal(isIOSSafari({ userAgent: IPHONE_CHROME, platform: 'iPhone', maxTouchPoints: 5 }), false);
  assert.equal(isIOSSafari({ userAgent: IPHONE_FIREFOX, platform: 'iPhone', maxTouchPoints: 5 }), false);
  assert.equal(isIOSSafari({ userAgent: IPHONE_EDGE, platform: 'iPhone', maxTouchPoints: 5 }), false);
  // Safari do Mac não precisa do guia da Tela de Início.
  assert.equal(isIOSSafari({ userAgent: MAC_SAFARI, platform: 'MacIntel', maxTouchPoints: 0 }), false);
  assert.equal(isIOSSafari({ userAgent: ANDROID_CHROME, platform: 'Linux armv8l', maxTouchPoints: 5 }), false);
  assert.equal(isIOSSafari({ userAgent: WINDOWS_EDGE, platform: 'Win32', maxTouchPoints: 0 }), false);
  assert.equal(isIOSSafari({}), false);
});

test('isStandalone considera navigator.standalone e display-mode', () => {
  assert.equal(isStandalone({ standaloneNavigator: true, displayModeStandalone: false }), true);
  assert.equal(isStandalone({ standaloneNavigator: false, displayModeStandalone: true }), true);
  assert.equal(isStandalone({ standaloneNavigator: false, displayModeStandalone: false }), false);
  assert.equal(isStandalone({}), false);
  // Só o valor booleano estrito conta.
  assert.equal(isStandalone({ standaloneNavigator: 'yes' }), false);
});

test('shouldAutoShowInstallGuide só aparece no Safari iOS fora do modo instalado', () => {
  const base = { userAgent: IPHONE_SAFARI, platform: 'iPhone', maxTouchPoints: 5 };
  assert.equal(shouldAutoShowInstallGuide(base), true);
  assert.equal(shouldAutoShowInstallGuide({ ...base, standalone: true }), false);
  assert.equal(shouldAutoShowInstallGuide({ ...base, userAgent: IPHONE_CHROME }), false);
  assert.equal(shouldAutoShowInstallGuide({ userAgent: ANDROID_CHROME, platform: 'Linux', maxTouchPoints: 5 }), false);
  assert.equal(shouldAutoShowInstallGuide({ userAgent: WINDOWS_EDGE, platform: 'Win32', maxTouchPoints: 0 }), false);
  assert.equal(shouldAutoShowInstallGuide({}), false);
});
