/**
 * Detecção de plataforma para o guia de instalação.
 * Safari no iOS não tem beforeinstallprompt: o guia é sempre manual.
 */

export function isIOSDevice({ userAgent = '', platform = '', maxTouchPoints = 0 } = {}) {
  if (/iPad|iPhone|iPod/i.test(userAgent)) return true;
  // iPadOS 13+ em modo desktop se apresenta como Mac com tela sensível ao toque.
  return platform === 'MacIntel' && maxTouchPoints > 1;
}

export function isOtherIOSBrowser(userAgent = '') {
  return /CriOS|FxiOS|EdgiOS|OPiOS|OPT\/|DuckDuckGo|YaBrowser|GSA\/|AlohaBrowser|Coast/i.test(userAgent);
}

/** Safari "de verdade" no iOS (fora dos navegadores que usam WebKit com outra interface). */
export function isIOSSafari({ userAgent = '', platform = '', maxTouchPoints = 0 } = {}) {
  if (!isIOSDevice({ userAgent, platform, maxTouchPoints })) return false;
  if (isOtherIOSBrowser(userAgent)) return false;
  return /Safari/i.test(userAgent);
}

export function isStandalone({ standaloneNavigator = false, displayModeStandalone = false } = {}) {
  return standaloneNavigator === true || displayModeStandalone === true;
}

/** Só mostra o guia automaticamente no Safari do iPhone/iPad fora do modo instalado. */
export function shouldAutoShowInstallGuide({
  userAgent = '',
  platform = '',
  maxTouchPoints = 0,
  standalone = false,
} = {}) {
  return !standalone && isIOSSafari({ userAgent, platform, maxTouchPoints });
}
