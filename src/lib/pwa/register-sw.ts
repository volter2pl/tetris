let hasRegistered = false;

export const registerServiceWorker = () => {
  if (hasRegistered || typeof window === "undefined" || !("serviceWorker" in navigator)) return;
  hasRegistered = true;
  // One worker at the root of the app (e.g. GitHub Pages /tetris/) serves both games.
  // Registered right away: by the time effects run, the load event may already have fired.
  navigator.serviceWorker.register(`${process.env.NEXT_PUBLIC_BASE_PATH ?? ""}/service-worker.js`).catch((error) => console.error("SW registration failed", error));
};
