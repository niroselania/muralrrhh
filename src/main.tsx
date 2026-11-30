import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import { App } from "./App";
import { ConfirmDialogProvider } from "./components/confirm-dialog";
import { Toaster } from "./components/ui/sonner";
import "./index.css";

createRoot(document.getElementById("root")!).render(
  <StrictMode>
    <ConfirmDialogProvider>
      <main className="flex min-h-screen flex-col">
        <App />
      </main>
      <Toaster />
    </ConfirmDialogProvider>
  </StrictMode>,
);
