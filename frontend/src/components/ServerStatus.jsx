import { useEffect, useState } from "react";

export default function ServerStatus() {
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

  if (status === "ok") {
    return (
      <span className="status-badge status-ok">
        <span className="status-dot" aria-hidden="true" />
        Server online
      </span>
    );
  }
  if (status === "error") {
    return (
      <span className="status-badge status-error">
        <span className="status-dot" aria-hidden="true" />
        Server offline
      </span>
    );
  }
  return (
    <span className="status-badge status-checking">
      <span className="status-dot" aria-hidden="true" />
      Checking...
    </span>
  );
}
