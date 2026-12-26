import { useEffect, useState } from "react";

export default function ServerStatus({ compact = false }) {
  const [status, setStatus] = useState("checking");

  useEffect(() => {
    let active = true;
    fetch("/api/health")
      .then(async (res) => {
        if (!res.ok) throw new Error("not ok");
        const text = (await res.text()).trim();
        if (active) setStatus(text === "ok" ? "ok" : "error");
      })
      .catch(() => {
        if (active) setStatus("error");
      });
    return () => {
      active = false;
    };
  }, []);

  const label =
    status === "ok"
      ? "Server online"
      : status === "error"
      ? "Server offline"
      : "Checking server...";

  const stateClass =
    status === "ok"
      ? "status-ok"
      : status === "error"
      ? "status-error"
      : "status-checking";

  if (compact) {
    return (
      <span
        className={`status-badge status-compact ${stateClass}`}
        role="status"
        aria-label={label}
        data-tooltip={label}
      >
        <span className="status-dot" aria-hidden="true" />
      </span>
    );
  }

  return (
    <span className={`status-badge ${stateClass}`} role="status">
      <span className="status-dot" aria-hidden="true" />
      {status === "checking" ? "Checking..." : label}
    </span>
  );
}
