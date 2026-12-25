export function requireAuthAction(actionLabel, callback) {
  if (window.socialxUser) {
    callback?.();
    return;
  }
  window.dispatchEvent(new CustomEvent("socialx-auth-gate", {
    detail: { actionLabel, next: `${window.location.pathname}${window.location.search}${window.location.hash}` },
  }));
}
