(function () {
  "use strict";
  if (window.__depoPushClientLoaded) return;
  window.__depoPushClientLoaded = true;

  const PREFS_KEY = "depo_push_preferences_v1";
  const DISMISS_KEY = "depo_push_prompt_dismissed_until_v1";
  const PUBLIC_KEY_CACHE = "depo_push_public_key_v1";
  const DEFAULT_PREFS = { schedule: true, announcements: true, maintenance: true };
  let configPromise = null;
  let registrationPromise = null;
  let subscribePromise = null;
  let promptElement = null;

  function supported() {
    return window.isSecureContext && "serviceWorker" in navigator && "PushManager" in window && "Notification" in window;
  }

  function base64ToBytes(value) {
    const input = String(value || "").replace(/-/g, "+").replace(/_/g, "/");
    const padding = "=".repeat((4 - input.length % 4) % 4);
    const raw = atob(input + padding);
    return Uint8Array.from(raw, function (character) { return character.charCodeAt(0); });
  }

  function getPreferences() {
    try {
      const saved = JSON.parse(localStorage.getItem(PREFS_KEY) || "null");
      if (saved && typeof saved === "object") {
        return {
          schedule: saved.schedule !== false,
          announcements: saved.announcements !== false,
          maintenance: saved.maintenance !== false
        };
      }
    } catch (_) {}
    return Object.assign({}, DEFAULT_PREFS);
  }

  async function loadConfig() {
    if (configPromise) return configPromise;
    configPromise = (async function () {
      const response = await fetch("./api/push?config=1", {
        method: "GET",
        cache: "no-store",
        headers: { Accept: "application/json" },
        signal: AbortSignal.timeout(8000)
      });
      const result = await response.json().catch(function () { return {}; });
      if (!response.ok || !result.ok) throw new Error(result.error || "Konfigurasi Push belum dapat diperiksa.");
      return result;
    })();
    try { return await configPromise; }
    catch (error) { configPromise = null; throw error; }
  }

  async function getRegistration() {
    if (registrationPromise) return registrationPromise;
    registrationPromise = (async function () {
      const registration = await navigator.serviceWorker.register("./sw.js");
      await navigator.serviceWorker.ready;
      return registration;
    })();
    try { return await registrationPromise; }
    catch (error) { registrationPromise = null; throw error; }
  }

  async function postSubscription(subscription) {
    const response = await fetch("./api/push", {
      method: "POST",
      headers: { "Content-Type": "application/json", Accept: "application/json" },
      body: JSON.stringify({ action: "subscribe", subscription: subscription.toJSON(), preferences: getPreferences() }),
      signal: AbortSignal.timeout(10000)
    });
    const result = await response.json().catch(function () { return {}; });
    if (!response.ok || !result.ok) throw new Error(result.error || "Pendaftaran perangkat untuk Push gagal.");
    return result;
  }

  async function ensureSubscription() {
    if (!supported()) return { ok: false, reason: "unsupported" };
    if (Notification.permission !== "granted") return { ok: false, reason: Notification.permission };
    if (subscribePromise) return subscribePromise;
    subscribePromise = (async function () {
      const config = await loadConfig();
      if (!config.available || !config.publicKey) {
        const reason = config.configuration && config.configuration.reason || "vapid_not_configured";
        throw new Error("Push belum aktif di server (" + reason + "). Periksa Environment Variables Vercel dan lakukan redeploy.");
      }
      const registration = await getRegistration();
      let subscription = await registration.pushManager.getSubscription();
      const expectedKey = base64ToBytes(config.publicKey);
      let previousPublicKey = "";
      try { previousPublicKey = localStorage.getItem(PUBLIC_KEY_CACHE) || ""; } catch (_) {}
      const keyChanged = Boolean(previousPublicKey && previousPublicKey !== config.publicKey);
      if (subscription && keyChanged) {
        await subscription.unsubscribe();
        subscription = null;
      }
      if (subscription && subscription.options && subscription.options.applicationServerKey) {
        const currentKey = new Uint8Array(subscription.options.applicationServerKey);
        const sameKey = currentKey.length === expectedKey.length && currentKey.every(function (value, index) { return value === expectedKey[index]; });
        if (!sameKey) {
          await subscription.unsubscribe();
          subscription = null;
        }
      }
      if (!subscription) {
        subscription = await registration.pushManager.subscribe({
          userVisibleOnly: true,
          applicationServerKey: expectedKey
        });
      }
      await postSubscription(subscription);
      try { localStorage.setItem(PUBLIC_KEY_CACHE, config.publicKey); } catch (_) {}
      return { ok: true, subscription: subscription };
    })();
    try { return await subscribePromise; }
    finally { subscribePromise = null; }
  }

  function removePrompt() {
    if (promptElement && promptElement.parentNode) promptElement.parentNode.removeChild(promptElement);
    promptElement = null;
  }

  function createPrompt() {
    if (promptElement || document.getElementById("depoPushPermissionPrompt")) return;
    if (location.pathname.endsWith("notifications.html")) return;
    const style = document.createElement("style");
    style.id = "depoPushPromptStyle";
    style.textContent = "#depoPushPermissionPrompt{position:fixed;z-index:99990;left:16px;right:16px;bottom:calc(16px + env(safe-area-inset-bottom));max-width:520px;margin-left:auto;padding:16px;border:1px solid rgba(140,170,230,.28);border-radius:20px;background:rgba(8,17,31,.94);color:#f4f7ff;box-shadow:0 18px 60px rgba(0,0,0,.38);backdrop-filter:blur(22px);font:13px/1.55 Inter,-apple-system,BlinkMacSystemFont,Segoe UI,sans-serif}#depoPushPermissionPrompt .push-title{font-weight:850;font-size:14px;margin-bottom:4px}#depoPushPermissionPrompt .push-actions{display:flex;gap:8px;flex-wrap:wrap;margin-top:12px}#depoPushPermissionPrompt button{border:0;border-radius:11px;padding:10px 13px;font-weight:800;cursor:pointer}#depoPushPermissionPrompt .push-allow{background:#6688ff;color:#fff}#depoPushPermissionPrompt .push-later{background:rgba(255,255,255,.09);color:#e7edff;border:1px solid rgba(255,255,255,.12)}#depoPushPermissionPrompt .push-note{color:#aebbd3;font-size:11px;margin-top:5px}#depoPushPermissionPrompt .push-error{color:#ff9ba5;margin-top:8px;font-size:11px}";
    document.head.appendChild(style);
    const card = document.createElement("aside");
    card.id = "depoPushPermissionPrompt";
    card.setAttribute("role", "dialog");
    card.setAttribute("aria-label", "Aktifkan notifikasi Depo Kereta");
    card.innerHTML = '<div class="push-title">Aktifkan pemberitahuan Depo Kereta</div><div>Izinkan browser mengirim pembaruan jadwal, pengumuman, dan informasi pemeliharaan ke perangkat ini.</div><div class="push-note">Persetujuan browser hanya diminta sekali. Setelah diizinkan, perangkat akan didaftarkan otomatis setiap kali website dibuka.</div><div class="push-actions"><button type="button" class="push-allow" id="depoPushAllow">Izinkan Notifikasi</button><button type="button" class="push-later" id="depoPushLater">Nanti</button></div><div id="depoPushPromptError" class="push-error" aria-live="polite"></div>';
    document.body.appendChild(card);
    promptElement = card;
    card.querySelector("#depoPushLater").addEventListener("click", function () {
      try { localStorage.setItem(DISMISS_KEY, String(Date.now() + 3 * 24 * 60 * 60 * 1000)); } catch (_) {}
      removePrompt();
    });
    card.querySelector("#depoPushAllow").addEventListener("click", async function () {
      const button = this;
      const errorNode = card.querySelector("#depoPushPromptError");
      button.disabled = true;
      // requestPermission is intentionally called directly inside a user click.
      // Browsers do not permit websites to silently grant notification access.
      try {
        const permission = await Notification.requestPermission();
        if (permission !== "granted") {
          errorNode.textContent = permission === "denied"
            ? "Izin ditolak. Ubah izin Notifikasi untuk domain ini melalui pengaturan browser."
            : "Izin belum diberikan. Kamu dapat mengaktifkannya kembali nanti.";
          button.disabled = false;
          return;
        }
        await ensureSubscription();
        try { localStorage.removeItem(DISMISS_KEY); } catch (_) {}
        removePrompt();
        window.dispatchEvent(new CustomEvent("depo:push-ready"));
      } catch (error) {
        errorNode.textContent = error.message || "Notifikasi belum dapat diaktifkan.";
        button.disabled = false;
      }
    });
  }

  async function initialize() {
    if (!supported()) return;
    try {
      const config = await loadConfig();
      if (!config.available) return;
      if (Notification.permission === "granted") {
        // Existing consent is reused; device registration is refreshed silently.
        await ensureSubscription();
        return;
      }
      if (Notification.permission === "denied") return;
      let dismissedUntil = 0;
      try { dismissedUntil = Number(localStorage.getItem(DISMISS_KEY)) || 0; } catch (_) {}
      if (Date.now() < dismissedUntil) return;
      window.setTimeout(createPrompt, 4500);
    } catch (error) {
      console.warn("Depo Kereta Push initialization:", error.message || error);
    }
  }

  window.DepoKeretaPush = {
    ensureSubscription: ensureSubscription,
    loadConfig: loadConfig,
    requestPermission: function () {
      if (!supported()) return Promise.resolve({ ok: false, reason: "unsupported" });
      return Notification.requestPermission().then(function (permission) {
        return permission === "granted" ? ensureSubscription() : { ok: false, reason: permission };
      });
    }
  };

  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", initialize, { once: true });
  else initialize();
  document.addEventListener("visibilitychange", function () {
    if (document.visibilityState === "visible" && supported() && Notification.permission === "granted") {
      ensureSubscription().catch(function (error) { console.warn("Push resubscribe:", error.message || error); });
    }
  });
})();
