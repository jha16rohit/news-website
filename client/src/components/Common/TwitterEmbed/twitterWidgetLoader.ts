/**
 * Singleton Twitter/X widgets.js script loader.
 *
 * Loads https://platform.twitter.com/widgets.js exactly once and shares
 * readiness state across all callers. Handles already-loaded, currently
 * loading, newly injected, and failed states. Supports safe retry after
 * failure.
 */

// Module-level state shared across all callers
let scriptLoadingPromise: Promise<void> | null = null
let twitterWidgetsReady = false

// Widget rendering state. Twitter's widgets.load() renders in place, but we
// avoid overlapping calls when an article changes while a previous render is
// still in flight.
const MIN_TWEET_WIDTH = 220
const MAX_TWEET_WIDTH = 550
let widgetsLoadInFlight = false
let inFlightWidgetScope: HTMLElement | null = null
let pendingWidgetScope: HTMLElement | null = null
let widgetLoadGeneration = 0

/**
 * Load the Twitter widgets script exactly once.
 *
 * Resolves when window.twttr.widgets.load is available.
 * Rejects on load failure but allows retry on subsequent calls.
 *
 * Handles:
 *   - Already loaded: resolves immediately
 *   - Currently loading: returns the same in-flight promise
 *   - Newly injected: creates <script>, appends to body
 *   - Failed: rejects, clears in-flight promise so next call can retry
 *
 * @param scope - Optional container whose tweet widths should be measured
 *                before widgets.js performs its initial page scan.
 * @param measureWidth - Set false when preloading before the article DOM is
 *                       mounted so unrelated tweets are not resized.
 */
export async function loadTwitterWidgetScript(
  scope?: HTMLElement,
  measureWidth = true,
): Promise<void> {
  // Set widths before widgets.js auto-renders the blockquotes on load.
  if (measureWidth) {
    const widthScope = scope ?? document.body
    if (widthScope.isConnected) {
      applyWidgetWidths(widthScope)
    }
  }

  // If already ready, resolve immediately
  if (twitterWidgetsReady && window.twttr?.widgets?.load) {
    return
  }

  // If a load is already in progress, return the same promise
  if (scriptLoadingPromise) {
    return scriptLoadingPromise
  }

  // Check for existing script element in DOM (avoid duplicate injection)
  const existingScript = Array.from(document.scripts).find(
    (s: HTMLScriptElement) => s.src && s.src.includes("platform.twitter.com/widgets.js")
  )

  scriptLoadingPromise = new Promise((resolve, reject) => {
    const onLoad = () => {
      twitterWidgetsReady = true
      resolve()
    }
    const onError = (event: Event | string) => {
      twitterWidgetsReady = false
      // Allow retry: clear in-flight promise so next call can retry
      scriptLoadingPromise = null
      reject(new Error(`Failed to load Twitter widgets script: ${String(event)}`))
    }

    if (existingScript) {
      // Script already present in DOM
      if (window.twttr) {
        // Already loaded and ready
        onLoad()
      } else {
        // Still loading — wait for its load event. Remove a failed script so a
        // later navigation can retry instead of waiting for an event that
        // already fired.
        existingScript.addEventListener("load", onLoad, { once: true })
        existingScript.addEventListener(
          "error",
          (event) => {
            existingScript.remove()
            onError(event)
          },
          { once: true },
        )
      }
    } else {
      // Inject new script
      const script = document.createElement("script")
      script.src = "https://platform.twitter.com/widgets.js"
      script.async = true
      script.onload = onLoad
      script.onerror = (event) => {
        script.remove()
        onError(event)
      }
      document.body.appendChild(script)
    }
  })

  return scriptLoadingPromise
}

/**
 * Give Twitter the measured width of each unrendered tweet's container so the
 * iframe is rendered at the correct size instead of being CSS-clamped after
 * Twitter has already calculated its dimensions.
 */
function applyWidgetWidths(scope: HTMLElement): void {
  const scopeWidth = scope.getBoundingClientRect().width

  scope.querySelectorAll<HTMLElement>("blockquote.twitter-tweet").forEach((blockquote) => {
    // Already rendered widgets keep the dimensions Twitter calculated for them.
    if (
      blockquote.classList.contains("twitter-tweet-rendered") ||
      blockquote.querySelector("iframe")
    ) {
      return
    }

    // The blockquote is styled to fill its available space (up to 550px), so
    // measuring it gives Twitter the width it should render the embed at.
    const measuredWidth = blockquote.getBoundingClientRect().width || scopeWidth
    if (!measuredWidth) return

    const width = Math.max(
      MIN_TWEET_WIDTH,
      Math.min(MAX_TWEET_WIDTH, Math.floor(measuredWidth)),
    )
    blockquote.setAttribute("data-width", String(width))
  })
}

/**
 * Apply the measured width to unrendered tweets without initializing widgets.
 * Used when the script was preloaded before the article body mounted.
 */
export function prepareTwitterWidgetWidths(scope: HTMLElement): void {
  if (scope.isConnected) {
    applyWidgetWidths(scope)
  }
}

function finishWidgetLoad(generation: number): void {
  // A newer load replaced this one because its scope was disconnected.
  if (generation !== widgetLoadGeneration) return

  widgetsLoadInFlight = false
  inFlightWidgetScope = null

  const nextScope = pendingWidgetScope
  pendingWidgetScope = null
  if (nextScope?.isConnected) {
    runWidgetLoad(nextScope)
  }
}

function runWidgetLoad(scope: HTMLElement): void {
  if (!twitterWidgetsReady || !window.twttr?.widgets?.load) {
    return
  }

  const generation = ++widgetLoadGeneration
  widgetsLoadInFlight = true
  inFlightWidgetScope = scope

  try {
    applyWidgetWidths(scope)
    Promise.resolve(window.twttr.widgets.load(scope))
      .catch(() => {
        // Leave the blockquotes as fallback links if Twitter fails to render.
      })
      .finally(() => finishWidgetLoad(generation))
  } catch {
    finishWidgetLoad(generation)
  }
}

/**
 * Initialize Twitter widgets after article DOM is available.
 *
 * Calls window.twttr.widgets.load() scoped to the given container
 * (defaults to document.body). Repeated calls are queued rather than run
 * concurrently.
 *
 * @param scope - Container element to scope widget initialization to.
 *                Defaults to document.body.
 */
export function initializeTwitterWidgets(scope?: HTMLElement): void {
  if (!twitterWidgetsReady || !window.twttr?.widgets?.load) {
    return
  }

  const target = scope ?? document.body
  if (!target.isConnected) {
    return
  }

  if (widgetsLoadInFlight) {
    if (inFlightWidgetScope?.isConnected) {
      // Queue one follow-up pass even for the same scope. React can add a new
      // live-update tweet after the current widgets.load() scan has already
      // passed that DOM node, so dropping same-scope calls can leave the new
      // tweet unrendered.
      if (pendingWidgetScope !== target) {
        pendingWidgetScope = target
      }
      return
    }

    // The previous scope belongs to an article that is no longer mounted.
    // Start the new scope immediately; the old generation is ignored when it
    // eventually settles.
    pendingWidgetScope = null
  }

  runWidgetLoad(target)
}

/**
 * Check whether the Twitter widgets API is ready.
 */
export function isTwitterWidgetsReady(): boolean {
  return twitterWidgetsReady && !!window.twttr?.widgets?.load
}
