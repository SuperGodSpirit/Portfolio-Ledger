import React from "react";
import ReactDOM from "react-dom/client";
import { BrowserRouter } from "react-router-dom";
import App from "./App";
import { AuthProvider } from "./context/AuthContext";
import { LoadingProvider } from "./context/LoadingContext";
import { StealthProvider } from "./context/StealthContext";
import { NotificationInboxProvider } from "./hooks/useInAppNotifications";
import "@fontsource/outfit";
import "@fontsource/jetbrains-mono";
import "./index.css";
import "./phone.css";

ReactDOM.createRoot(document.getElementById("root")!).render(
  <React.StrictMode>
    <BrowserRouter
      future={{
        v7_startTransition: true,
        v7_relativeSplatPath: true,
      }}
    >
      <LoadingProvider>
        <AuthProvider>
          <StealthProvider>
            <NotificationInboxProvider>
              <App />
            </NotificationInboxProvider>
          </StealthProvider>
        </AuthProvider>
      </LoadingProvider>
    </BrowserRouter>
  </React.StrictMode>,
);
