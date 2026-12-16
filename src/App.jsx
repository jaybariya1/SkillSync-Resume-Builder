import { useEffect } from "react";
import { Outlet } from "react-router-dom";
import { ToastProvider } from "./components/ui/toast.jsx";

let legacyResumeDraftCleaned = false;

function cleanupLegacyResumeDraft() {
  if (legacyResumeDraftCleaned) return;
  legacyResumeDraftCleaned = true;
  try {
    if (typeof window !== "undefined" && window.localStorage) {
      window.localStorage.removeItem("resume_draft");
    }
  } catch {
    // Ignore unavailable or restricted localStorage
  }
}

function App() {
  useEffect(() => {
    cleanupLegacyResumeDraft();
  }, []);

  return (
    <ToastProvider>
      <div className="min-h-screen bg-background">
        <main>
          <Outlet />
        </main>
      </div>
    </ToastProvider>
  );
}

export default App;
