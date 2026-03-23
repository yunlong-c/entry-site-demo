(function bootstrapEntrySite() {
  const runtimeConfig = window.ENTRY_SITE_CONFIG || {};
  const LOCAL_STORAGE_KEYS = {
    assignment: "entry_site_assignment",
    browserId: "entry_site_browser_id"
  };
  const DEMO_ARMS = ["table", "graph", "video"];

  const FALLBACK_DELAY_MS =
    Number.isFinite(Number(runtimeConfig.fallbackDelayMs)) &&
    Number(runtimeConfig.fallbackDelayMs) > 0
      ? Number(runtimeConfig.fallbackDelayMs)
      : 1800;
  const statusText = document.getElementById("status-text");
  const fallbackLink = document.getElementById("fallback-link");

  let fallbackTimer = null;
  let inFlight = false;
  let cachedTargetUrl = null;

  function createOpaqueId() {
    if (window.crypto && typeof window.crypto.randomUUID === "function") {
      return window.crypto.randomUUID();
    }

    return "xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx".replace(/[xy]/g, (character) => {
      const randomValue = Math.floor(Math.random() * 16);
      const computedValue = character === "x" ? randomValue : (randomValue & 0x3) | 0x8;
      return computedValue.toString(16);
    });
  }

  function readStoredAssignment() {
    try {
      const rawValue = window.localStorage.getItem(LOCAL_STORAGE_KEYS.assignment);
      return rawValue ? JSON.parse(rawValue) : null;
    } catch (error) {
      return null;
    }
  }

  function writeStoredAssignment(assignment) {
    try {
      window.localStorage.setItem(
        LOCAL_STORAGE_KEYS.assignment,
        JSON.stringify(assignment)
      );
    } catch (error) {
      // Ignore local storage errors on strict browsers.
    }
  }

  function getOrCreateBrowserId() {
    try {
      const existing = window.localStorage.getItem(LOCAL_STORAGE_KEYS.browserId);
      if (existing) {
        return existing;
      }

      const nextValue = createOpaqueId();
      window.localStorage.setItem(LOCAL_STORAGE_KEYS.browserId, nextValue);
      return nextValue;
    } catch (error) {
      return createOpaqueId();
    }
  }

  function revealFallback() {
    if (!fallbackLink) {
      return;
    }

    fallbackLink.hidden = false;
    fallbackLink.onclick = function onFallbackClick(event) {
      if (!cachedTargetUrl) {
        event.preventDefault();
        startRouting({ manualRetry: true });
        return;
      }

      fallbackLink.href = cachedTargetUrl;
    };
  }

  function scheduleFallback() {
    window.clearTimeout(fallbackTimer);
    fallbackTimer = window.setTimeout(() => {
      revealFallback();
    }, FALLBACK_DELAY_MS);
  }

  function redirectTo(url) {
    cachedTargetUrl = url;
    if (fallbackLink) {
      fallbackLink.href = url;
    }
    window.location.replace(url);
  }

  function buildDemoAssignment(browserId) {
    const storedAssignment = readStoredAssignment();
    if (storedAssignment && storedAssignment.targetUrl) {
      return storedAssignment;
    }

    const assignedArm =
      DEMO_ARMS[Math.floor(Math.random() * DEMO_ARMS.length)] || DEMO_ARMS[0];
    const targetUrl = runtimeConfig.demoTargetUrls?.[assignedArm];

    return {
      assignedArm,
      assignedAt: new Date().toISOString(),
      assignmentId: browserId,
      targetUrl
    };
  }

  async function requestAssignment(browserId) {
    if (runtimeConfig.mode === "client_demo") {
      return buildDemoAssignment(browserId);
    }

    const apiUrl = runtimeConfig.apiUrl || "/api/assign";
    const response = await window.fetch(apiUrl, {
      body: JSON.stringify({ browserId }),
      credentials: "include",
      headers: {
        "Content-Type": "application/json"
      },
      method: "POST"
    });

    const payload = await response.json().catch(() => ({}));
    if (!response.ok) {
      throw new Error(payload.error || payload.message || "Assignment request failed.");
    }

    return payload;
  }

  async function startRouting({ manualRetry = false } = {}) {
    if (inFlight) {
      return;
    }

    inFlight = true;
    scheduleFallback();

    if (manualRetry) {
      statusText.textContent = "正在重新连接正式问卷，请稍候。";
    }

    const browserId = getOrCreateBrowserId();

    try {
      const payload = await requestAssignment(browserId);
      const assignmentSnapshot = {
        assignedArm: payload.assignedArm,
        assignedAt: payload.assignedAt,
        assignmentId: payload.assignmentId,
        targetUrl: payload.targetUrl
      };

      cachedTargetUrl = payload.targetUrl;
      writeStoredAssignment(assignmentSnapshot);
      statusText.textContent = "即将进入正式问卷，请稍候。";
      redirectTo(payload.targetUrl);
    } catch (error) {
      const storedAssignment = readStoredAssignment();
      cachedTargetUrl = storedAssignment?.targetUrl || null;
      statusText.textContent = "网络较慢，系统正在继续尝试进入正式问卷。";
      revealFallback();
      inFlight = false;
    }
  }

  const storedAssignment = readStoredAssignment();
  cachedTargetUrl = storedAssignment?.targetUrl || null;
  startRouting();
})();
