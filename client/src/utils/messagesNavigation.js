export function shouldOpenMessagesSidebar(wideScreen, event) {
  return wideScreen && !event.ctrlKey && !event.metaKey && !event.shiftKey && !event.altKey;
}
