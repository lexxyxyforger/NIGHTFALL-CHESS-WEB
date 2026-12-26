/* Nightfall Chess: download.js
   Platform compatibility hints and dynamic APK download feedback.
   Release details are updated live by js/site-renderer.js from GitHub Releases. */
(function () {
  'use strict';

  var NF = (window.NF = window.NF || {});

  var RELEASE = {
    tag: '1.3.0',
    title: 'NIGHTFALL CHESS V1.3.0',
    publishedAt: '2026-12-25T21:54:00Z',
    fileName: 'nightfall-chess.apk',
    sizeBytes: 70430760,
    sizeLabel: '70.4 MB (67.2 MiB)',
    sha256: 'd4b8a96b2d114025994da9a393d400ee082e1429cc0af7d7b211a49932cd946d',
    minAndroid: 'Android 8.0 (API 26)',
    targetSdk: 35,
    abi: 'arm64-v8a',
    packageName: 'com.nightfall.chess',
    downloadUrl:
      'https://github.com/lexxyxyforger/NIGHTFALL-CHESS/releases/download/1.3.0/nightfall-chess.apk',
    releasePageUrl: 'https://github.com/lexxyxyforger/NIGHTFALL-CHESS/releases/tag/1.3.0',
    hasApk: true
  };

  NF.release = RELEASE;

  function platformMessage() {
    var ua = navigator.userAgent || '';
    var isAndroid = /Android/i.test(ua);
    var isAppleMobile = /iPhone|iPad|iPod/i.test(ua) || (/Macintosh/i.test(ua) && 'ontouchend' in document);
    var isMobile = /Mobi|Tablet/i.test(ua);

    if (isAndroid) {
      return {
        title: 'Android device detected',
        text:
          'This APK targets Android 8.0+ on arm64-v8a. Most current Android phones are arm64; 32-bit phones and x86_64 emulators are not supported.',
        state: 'android'
      };
    }
    if (isAppleMobile) {
      return {
        title: 'Apple device detected',
        text:
          'Nightfall Chess is distributed as an Android APK, so it cannot be installed on iPhone or iPad. You can still download the file to transfer to an Android device.',
        state: 'other'
      };
    }
    return {
      title: isMobile ? 'Non-Android device detected' : 'Desktop browser detected',
      text:
        'You can download the APK here and transfer it to an arm64 Android 8.0+ device. It cannot be installed on Windows, macOS, Linux, or iOS.',
      state: 'other'
    };
  }

  function initPlatformHint() {
    var host = document.querySelector('[data-platform-note]');
    if (!host) return;
    var info = platformMessage();
    var title = host.querySelector('[data-platform-title]');
    var text = host.querySelector('[data-platform-text]');
    if (title) title.textContent = info.title;
    if (text) text.textContent = info.text;
    host.setAttribute('data-platform-state', info.state);
  }

  function initDownloadLinks() {
    document.addEventListener('click', function (event) {
      var link = event.target.closest('[data-apk-link]');
      if (!link) return;
      if (link.getAttribute('aria-disabled') === 'true') {
        NF.toast('No direct APK asset attached to this release. Opening GitHub Releases.');
        return;
      }
      var rel = NF.release || RELEASE;
      var name = rel.fileName || 'nightfall-chess.apk';
      var size = rel.sizeBytes ? (rel.sizeBytes / 1000000).toFixed(1) + ' MB' : 'latest build';
      NF.toast('Downloading ' + name + ' (' + size + ') from GitHub Releases.');
    });
  }

  NF.ready(function () {
    initPlatformHint();
    initDownloadLinks();
  });
})();
