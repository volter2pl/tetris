let hasRegistered = false;

export const registerServiceWorker = () => {
  if (hasRegistered || typeof window === "undefined" || !("serviceWorker" in navigator)) return;
  hasRegistered = true;
  // Relative URL so it also works under a base path (e.g. GitHub Pages /tetris/).
  // Registered right away: by the time effects run, the load event may already have fired.
  navigator.serviceWorker.register("./service-worker.js").catch((error) => console.error("SW registration failed", error));
};
