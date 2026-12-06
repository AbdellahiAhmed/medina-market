import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import { BrowserRouter } from "react-router";
import { Toaster } from "@/components/ui/sonner";
import { TooltipProvider } from "@/components/ui/tooltip";
import { ErreurApi } from "@/lib/api";
import App from "./App";
import "./index.css";

const client = new QueryClient({
    defaultOptions: {
        queries: {
            staleTime: 30 * 1000,
            refetchOnWindowFocus: false,
            // On ne réessaie pas une erreur métier (400, 401, 403, 404) : elle se reproduirait.
            retry: (tentative, erreur) => !(erreur instanceof ErreurApi && erreur.statut >= 400 && erreur.statut < 500) && tentative < 2,
        },
    },
});

createRoot(document.getElementById("root")!).render(
    <StrictMode>
        <QueryClientProvider client={client}>
            <BrowserRouter>
                <TooltipProvider>
                    <App />
                    <Toaster theme="light" position="top-center" richColors={false} />
                </TooltipProvider>
            </BrowserRouter>
        </QueryClientProvider>
    </StrictMode>,
);
