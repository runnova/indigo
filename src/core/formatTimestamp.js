import { state } from "../state";

function getClockOptions(format = state.settings.timestampFormat) {
  if (format === "utc") {
    return { hour12: true, timeZone: "UTC" };
  }
  if (format === "24h") {
    return { hour12: false };
  }
  return { hour12: true };
}

export function formatTime(input, options = {}) {
  const date = input instanceof Date ? input : new Date(input);
  if (Number.isNaN(date.getTime())) return "";
  if (state.settings.timestampFormat === "unix") {
    return String(Math.floor(date.getTime() / 1000));
  }
  const formatted = date.toLocaleTimeString([], {
    ...options,
    ...getClockOptions(),
  });
  return state.settings.timestampFormat === "utc" ? `${formatted} UTC` : formatted;
}

export function formatDateTime(input, options = {}) {
  const date = input instanceof Date ? input : new Date(input);
  if (Number.isNaN(date.getTime())) return "";
  if (state.settings.timestampFormat === "unix") {
    return String(Math.floor(date.getTime() / 1000));
  }
  const formatted = date.toLocaleString([], {
    ...options,
    ...getClockOptions(),
  });
  return state.settings.timestampFormat === "utc" ? `${formatted} UTC` : formatted;
}

export function formatDate(input, options = {}) {
  const date = input instanceof Date ? input : new Date(input);
  if (Number.isNaN(date.getTime())) return "";
  if (state.settings.timestampFormat === "unix") {
    return String(Math.floor(date.getTime() / 1000));
  }
  const clockOpts =
    state.settings.timestampFormat === "utc" ? { timeZone: "UTC" } : {};
  return date.toLocaleDateString([], {
    ...options,
    ...clockOpts,
  });
}
