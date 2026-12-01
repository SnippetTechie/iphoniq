"use client";

import { useEffect } from "react";

/** Last line of defence: the app frame itself failed. Plain styles, because the app's stylesheet may not be there. */
export default function GlobalError({ error, retry }: { error: unknown; retry: () => void }) {
  useEffect(() => {
    console.error(error);
  }, [error]);
  return (
    <html lang="en-IN">
      <body style={{ margin: 0, fontFamily: "system-ui, sans-serif", background: "#f2f3f7", color: "#13152a" }}>
        <title>iPhoniq</title>
        <div style={{ maxWidth: 420, margin: "12vh auto", padding: 32, background: "#fff", borderRadius: 18, textAlign: "center", border: "1px solid #eaecf2" }}>
          <h1 style={{ fontSize: 22, margin: "0 0 8px" }}>iPhoniq couldn&apos;t start</h1>
          <p style={{ fontSize: 15, color: "#4a4f68", lineHeight: 1.5 }}>Nothing you saved is lost. Check the internet connection and try again.</p>
          <button
            onClick={() => retry()}
            style={{ marginTop: 16, padding: "10px 20px", borderRadius: 12, border: 0, background: "#3d36d9", color: "#fff", fontSize: 15, fontWeight: 600, cursor: "pointer" }}
          >
            Try again
          </button>
        </div>
      </body>
    </html>
  );
}
